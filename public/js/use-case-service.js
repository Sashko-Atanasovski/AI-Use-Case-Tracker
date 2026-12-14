// Supabase calls for use cases and their images (table use_cases, private bucket use-case-images).
// Every failure becomes an Error with a readable `userMessage`, like js/auth-service.js.
// Exposed as window.UseCaseService. Tests pass a fake client to UseCaseService.create().
// RLS and Storage policies decide what each user may do; this file only asks.
(function () {
  'use strict';

  var L = window.UseCaseLogic;
  var E = window.AuthErrors;

  var MESSAGES = {
    locked: 'This use case has been reviewed or deleted, so it can’t be changed anymore. Reload the page to see its current state.',
    imageTooLarge: 'The image is too large. The limit is 5 MB.',
    imageType: 'Choose a JPEG, PNG, WebP or GIF image.',
    imageNotSaved: 'The use case was saved, but the image couldn’t be uploaded. Try again with Edit.',
    imageNotChanged: 'The use case was saved, but the image couldn’t be changed. Try again with Edit.',
    imageNotShown: 'The image couldn’t be loaded.'
  };

  var SIGNED_URL_SECONDS = 3600;

  var COLUMNS = 'id, user_id, title, problem, ai_tool, department_id, hours_saved_per_week, status, ' +
    'manager_comment, image_path, created_at, updated_at, department:departments(name)';
  var COLUMNS_WITH_AUTHOR = COLUMNS + ', author:profiles!use_cases_user_id_fkey(full_name)';

  function withMessage(err, message) {
    err.userMessage = message;
    return err;
  }

  // Raw Supabase / Storage error -> Error with userMessage. `lockable` marks requests that
  // fail when the review lock applies (an employee changing their own use case).
  function toError(raw, lockable) {
    var err = E.wrap(raw);
    if (raw && raw.userMessage) return err;
    var message = String((raw && raw.message) || '');
    var status = String((raw && (raw.statusCode || raw.status)) || '');

    if (status === '413' || /maximum allowed size|too large/i.test(message)) return withMessage(err, MESSAGES.imageTooLarge);
    if (status === '415' || /mime type/i.test(message)) return withMessage(err, MESSAGES.imageType);
    if (lockable) {
      // 42501 = RLS / trigger refused; PGRST116 = .single() found no row (the update matched nothing).
      if (raw && (raw.code === '42501' || raw.code === 'PGRST116')) return withMessage(err, MESSAGES.locked);
      if (status === '403' || /row-level security/i.test(message)) return withMessage(err, MESSAGES.locked);
    }
    return err;
  }

  function create(client) {
    // Supabase returns { data, error } and rejects only on unexpected failures.
    function call(run, lockable) {
      return Promise.resolve()
        .then(run)
        .then(function (result) {
          if (result && result.error) throw toError(result.error, lockable);
          return result ? result.data : null;
        }, function (err) {
          throw toError(err, lockable);
        });
    }

    function table() {
      return client.from('use_cases');
    }

    function bucket() {
      return client.storage.from(L.BUCKET);
    }

    function logQuietly(label) {
      return function (err) {
        if (window.console) console.warn(label, err);
      };
    }

    // ---- reading ----

    // Only the user's own rows, newest first. The explicit user_id filter matters for
    // managers: RLS lets them read everyone's rows.
    function listMine(userId) {
      return call(function () {
        return table().select(COLUMNS).eq('user_id', userId).order('created_at', { ascending: false });
      }).then(function (rows) { return rows || []; });
    }

    // Every use case with its author's name (managers; RLS returns only own rows to others).
    function listAll() {
      return call(function () {
        return table().select(COLUMNS_WITH_AUTHOR).order('created_at', { ascending: false });
      }).then(function (rows) { return rows || []; });
    }

    // Company-wide totals from the database function dashboard_totals(), the same source the
    // public dashboard uses. Needs js/dashboard-logic.js on the page.
    function dashboardTotals() {
      return call(function () {
        return client.rpc('dashboard_totals');
      }).then(function (data) { return window.DashboardLogic.normalizeTotals(data); });
    }

    // ---- employee: own use cases ----

    // Status and manager comment are never sent: the database sets Idea / null.
    function createUseCase(values) {
      return call(function () {
        return table().insert(L.toUseCaseColumns(values)).select(COLUMNS).single();
      });
    }

    function updateUseCase(id, values) {
      return call(function () {
        return table().update(L.toUseCaseColumns(values)).eq('id', id).select(COLUMNS).single();
      }, true);
    }

    // Deletes the row; its image is removed afterwards, best effort.
    function deleteUseCase(row) {
      return call(function () {
        return table().delete().eq('id', row.id).select('id');
      }, true).then(function (deleted) {
        if (!deleted || deleted.length === 0) throw withMessage(new Error('Nothing deleted'), MESSAGES.locked);
        if (row.image_path) return removeFile(row.image_path).catch(logQuietly('Image cleanup failed:'));
      }).then(function () { return true; });
    }

    // ---- images ----

    function uploadImage(userId, useCaseId, file) {
      var path = L.imagePath(userId, useCaseId, file);
      return call(function () {
        return bucket().upload(path, file, { contentType: file.type, upsert: false, cacheControl: '3600' });
      }, true).then(function () { return path; });
    }

    function removeFile(path) {
      return call(function () { return bucket().remove([path]); }, true);
    }

    function setImagePath(id, path) {
      return call(function () {
        return table().update({ image_path: path }).eq('id', id).select(COLUMNS).single();
      }, true);
    }

    // Uploads the new image, points the row at it, then removes the old file.
    function setImage(userId, row, file) {
      return uploadImage(userId, row.id, file).then(function (path) {
        return setImagePath(row.id, path).then(function (updated) {
          if (row.image_path && row.image_path !== path) {
            return removeFile(row.image_path).catch(logQuietly('Old image cleanup failed:')).then(function () { return updated; });
          }
          return updated;
        }, function (err) {
          // The row didn't take the new path: don't leave the new file behind.
          return removeFile(path).catch(function () {}).then(function () { throw err; });
        });
      });
    }

    function removeImage(row) {
      if (!row.image_path) return Promise.resolve(row);
      return setImagePath(row.id, null).then(function (updated) {
        return removeFile(row.image_path).catch(logQuietly('Image cleanup failed:')).then(function () { return updated; });
      });
    }

    // { path: url } for every path that could be signed; missing ones are left out.
    function signedUrls(paths) {
      paths = (paths || []).filter(Boolean);
      if (!paths.length) return Promise.resolve({});
      return call(function () { return bucket().createSignedUrls(paths, SIGNED_URL_SECONDS); })
        .then(function (list) {
          var urls = {};
          (list || []).forEach(function (item) {
            if (item && item.path && item.signedUrl && !item.error) urls[item.path] = item.signedUrl;
          });
          return urls;
        });
    }

    function signedUrl(path) {
      return call(function () { return bucket().createSignedUrl(path, SIGNED_URL_SECONDS); })
        .then(function (data) {
          if (!data || !data.signedUrl) throw withMessage(new Error('No signed URL'), MESSAGES.imageNotShown);
          return data.signedUrl;
        });
    }

    // ---- save flows used by the employee form ----
    // Both resolve { row, warning }: the use case is saved even if only the image step failed.

    function saveNew(userId, values, file) {
      return createUseCase(values).then(function (row) {
        if (!file) return { row: row, warning: null };
        return setImage(userId, row, file).then(function (updated) {
          return { row: updated, warning: null };
        }, function (err) {
          logQuietly('Image upload failed:')(err);
          return { row: row, warning: MESSAGES.imageNotSaved };
        });
      });
    }

    // image: null (no change), { file } (attach / replace) or { remove: true }.
    function saveEdit(userId, row, values, image) {
      return updateUseCase(row.id, values).then(function (updated) {
        if (!image) return { row: updated, warning: null };
        var step = image.remove ? removeImage(updated) : setImage(userId, updated, image.file);
        return step.then(function (final) {
          return { row: final, warning: null };
        }, function (err) {
          logQuietly('Image change failed:')(err);
          return { row: updated, warning: MESSAGES.imageNotChanged };
        });
      });
    }

    // ---- manager: review ----

    // Only status and manager_comment. guard_use_case_write() rejects anything else
    // on other people's rows.
    function review(id, status, comment) {
      return call(function () {
        return table()
          .update({ status: status, manager_comment: L.cleanComment(comment) })
          .eq('id', id)
          .select(COLUMNS_WITH_AUTHOR)
          .single();
      });
    }

    return {
      listMine: listMine,
      listAll: listAll,
      dashboardTotals: dashboardTotals,
      createUseCase: createUseCase,
      updateUseCase: updateUseCase,
      deleteUseCase: deleteUseCase,
      uploadImage: uploadImage,
      setImage: setImage,
      removeImage: removeImage,
      signedUrls: signedUrls,
      signedUrl: signedUrl,
      saveNew: saveNew,
      saveEdit: saveEdit,
      review: review
    };
  }

  // The service for this page, or null when Supabase isn't configured.
  function fromConfig() {
    var client = window.SupabaseClient && window.SupabaseClient.get();
    return client ? create(client) : null;
  }

  window.UseCaseService = {
    MESSAGES: MESSAGES,
    create: create,
    fromConfig: fromConfig,
    toError: toError
  };
})();
