const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const test = require('node:test');
const { runInNewContext } = require('node:vm');

const origin = 'https://uni-bit.github.io';
const script = (directory, name, content) => {
  const html = readFileSync(join(__dirname, '..', directory, name), 'utf8');
  const match = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].find((entry) =>
    entry[1].includes(content));
  assert.ok(match, `missing ${content} in ${directory}/${name}`);
  return match[1];
};

for (const directory of ['public', 'docs']) {
  const fallback = script(directory, '404.html', 'location.replace');
  const restore = script(directory, 'index.html', 'history.replaceState');
  const redirect = (path) => {
    let next;
    const location = new URL(path, origin);
    location.replace = (url) => { next = new URL(url); };
    runInNewContext(fallback, { URL, window: { location } });
    return next;
  };
  const restorePath = (location) => {
    let path;
    const history = { replaceState: (_state, _title, url) => { path = url; } };
    runInNewContext(restore, { URL, URLSearchParams, window: { location, history } });
    return path;
  };

  test(`${directory}: direct links keep their path, query and fragment`, () => {
    for (const path of [
      '/portfolio/works',
      '/portfolio/works/25shibafes',
      '/portfolio/contact',
      '/portfolio/works/24shibafes?from=a%26b&tag=1&tag=2#details',
    ]) {
      const next = redirect(path);
      assert.equal(next.origin + next.pathname, origin + '/portfolio/');
      assert.equal(restorePath(next), path);
    }
  });

  test(`${directory}: home, out-of-scope routes and unsafe redirects are ignored`, () => {
    for (const path of ['/portfolio/', '/portfolio/404.html', '/other']) {
      assert.equal(redirect(path), undefined);
    }
    for (const path of ['//elsewhere.example/', '/portfolio/../other', '/elsewhere']) {
      const location = new URL('/portfolio/', origin);
      location.searchParams.set('__portfolio_route', path);
      assert.equal(restorePath(location), undefined);
    }
    assert.equal(restorePath(new URL('/portfolio/?p=unrelated', origin)), undefined);
  });
}
