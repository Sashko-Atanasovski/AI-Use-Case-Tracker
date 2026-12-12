// Tiny browser test helper: no npm, no build. Open tests/index.html to run.
(function () {
  'use strict';

  var tests = [];

  function test(name, fn) {
    tests.push({ name: name, fn: fn });
  }

  function assert(condition, message) {
    if (!condition) throw new Error(message || 'Assertion failed');
  }

  // Deep equality through JSON, good enough for plain data.
  function assertEqual(actual, expected, message) {
    var a = JSON.stringify(actual);
    var e = JSON.stringify(expected);
    if (a !== e) {
      throw new Error((message ? message + ': ' : '') + 'expected ' + e + ', got ' + a);
    }
  }

  function run(output) {
    var passed = 0;
    var failed = 0;
    var list = document.createElement('ol');
    list.className = 'results';
    output.appendChild(list);

    return tests.reduce(function (chain, t) {
      return chain.then(function () {
        var item = document.createElement('li');
        list.appendChild(item);
        return Promise.resolve()
          .then(function () { return t.fn(); })
          .then(function () {
            passed += 1;
            item.className = 'pass';
            item.textContent = 'PASS  ' + t.name;
          }, function (err) {
            failed += 1;
            item.className = 'fail';
            item.textContent = 'FAIL  ' + t.name + ' — ' + (err && err.message ? err.message : err);
          });
      });
    }, Promise.resolve()).then(function () {
      var summary = document.createElement('p');
      summary.className = 'summary ' + (failed ? 'fail' : 'pass');
      summary.textContent = passed + ' passed, ' + failed + ' failed';
      output.insertBefore(summary, list);
      document.title = (failed ? '✗ ' : '✓ ') + document.title;
    });
  }

  window.TestKit = { test: test, assert: assert, assertEqual: assertEqual, run: run };
})();
