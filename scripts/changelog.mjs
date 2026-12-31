// Entrada de CHANGELOG.md a partir de los commits (`feat(FEAT-1): texto`, `fix(FIX-1): texto`...).
const SECTIONS = { feat: 'Novedades', perf: 'Mejoras', security: 'Mejoras', fix: 'Arreglos' };
const TITLE = '# Cambios';

export const changelogEntry = (version, date, subjects) => {
  const commits = subjects
    .map((subject) => subject.match(/^(feat|perf|security|fix)(?:\(([^)]+)\))?!?: (.+)$/))
    .filter(Boolean)
    .map(([, type, id, text]) => ({ type, id, text }));
  const features = new Set(commits.filter((c) => c.type === 'feat' && c.id).map((c) => c.id));

  const lines = new Map();
  for (const { type, id, text } of commits) {
    // Arreglar algo que se estrena en esta misma versión no es noticia
    if (type === 'fix' && features.has(id)) continue;
    const line = `- ${text[0].toUpperCase()}${text.slice(1)}${id ? ` (${id})` : ''}`;
    lines.set(SECTIONS[type], [...(lines.get(SECTIONS[type]) ?? []), line]);
  }
  const body = [...new Set(Object.values(SECTIONS))]
    .filter((section) => lines.has(section))
    .map((section) => `### ${section}\n\n${lines.get(section).join('\n')}`);
  return [`## ${version} (${date})`, ...(body.length ? body : ['Cambios internos.'])].join('\n\n');
};

export const addEntry = (changelog, entry) =>
  `${[TITLE, entry, changelog.replace(TITLE, '').trim()].filter(Boolean).join('\n\n')}\n`;
