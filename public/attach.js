// What you can attach in the conversation with the manager: pictures, PDFs and common documents, up to 20 MB each.
// The server reads these same two lines (desk.js), so the window and the factory always agree.
export const TYPES = 'png jpg jpeg gif webp pdf docx xlsx pptx odt ods odp txt md csv tsv json xml html htm rtf yaml yml log', MB = 20;
const OLD = { doc: 'Word', xls: 'Excel', ppt: 'PowerPoint' };
export const kindOf = name => { const x = /\.([^.]+)$/.exec(String(name || ''))?.[1]?.toLowerCase() || ''; return /^(png|jpe?g|gif|webp)$/.test(x) ? 'picture' : x === 'pdf' ? 'pdf' : TYPES.split(' ').includes(x) ? 'document' : ''; };
export function fits(name, size) { // '' when the file can go, or a friendly sentence that says why not
  const x = /\.([^.]+)$/.exec(String(name || ''))?.[1]?.toLowerCase() || '';
  if (OLD[x]) return `“${name}” is an old ${OLD[x]} file I can’t read. Save it as .${x}x or as a PDF, then attach it again.`;
  if (!kindOf(name)) return `“${name}” can’t be attached here. You can attach pictures (PNG, JPG, GIF, WebP), PDFs and documents (Word, Excel, PowerPoint, OpenDocument, text, Markdown, CSV).`;
  if (size > MB * 1e6) return `“${name}” is ${(size / 1e6).toFixed(1)} MB, too big to attach. Files can be up to ${MB} MB each.`;
  if (!size) return `“${name}” is empty.`;
  return '';
}
