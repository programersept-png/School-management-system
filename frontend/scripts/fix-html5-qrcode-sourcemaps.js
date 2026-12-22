const fs = require('fs');
const path = require('path');

const packageRoot = path.resolve(__dirname, '..', 'node_modules', 'html5-qrcode');
const esmRoot = path.join(packageRoot, 'esm');
const sourceRoot = path.join(packageRoot, 'src');

const visit = (directory) => {
  if (!fs.existsSync(directory)) return;
  fs.readdirSync(directory, { withFileTypes: true }).forEach((entry) => {
    const filePath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      visit(filePath);
      return;
    }
    if (!entry.isFile() || !entry.name.endsWith('.map')) return;

    let sourceMap;
    try {
      sourceMap = JSON.parse(fs.readFileSync(filePath, 'utf8'));
    } catch {
      return;
    }
    if (!Array.isArray(sourceMap.sources)) return;

    let changed = false;
    sourceMap.sources = sourceMap.sources.map((source) => {
      if (typeof source !== 'string') return source;
      let candidate = source;
      while (candidate.startsWith('../')) {
        candidate = candidate.slice(3);
        const resolved = path.resolve(path.dirname(filePath), candidate);
        const relativeToSourceRoot = path.relative(sourceRoot, resolved);
        const isInsideSourceRoot = relativeToSourceRoot !== '..'
          && !relativeToSourceRoot.startsWith(`..${path.sep}`)
          && !path.isAbsolute(relativeToSourceRoot);
        if (isInsideSourceRoot && fs.existsSync(resolved)) {
          changed ||= candidate !== source;
          return candidate;
        }
      }
      return source;
    });

    if (changed) fs.writeFileSync(filePath, JSON.stringify(sourceMap));
  });
};

visit(esmRoot);
