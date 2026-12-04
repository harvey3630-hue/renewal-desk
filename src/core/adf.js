// Minimal Atlassian Document Format (ADF) builders for Jira Cloud REST v3 comment and description bodies.
// Reference: https://developer.atlassian.com/cloud/jira/platform/apps/document/structure/

export function textNode(text) {
  return { type: 'text', text: String(text) };
}

export function mentionNode(accountId, label) {
  return { type: 'mention', attrs: { id: accountId, text: label } };
}

function paragraph(inlineNodes) {
  const nodes = inlineNodes.filter((n) => !(n.type === 'text' && n.text === ''));
  return nodes.length ? { type: 'paragraph', content: nodes } : { type: 'paragraph', content: [] };
}

/** paragraphs: array of (string | inline node array). Always returns at least one block. */
export function doc(paragraphs) {
  const blocks = paragraphs.map((p) => paragraph(typeof p === 'string' ? [textNode(p)] : p));
  return { type: 'doc', version: 1, content: blocks.length ? blocks : [{ type: 'paragraph', content: [] }] };
}

/** Splits on line breaks; blank lines are dropped (ADF text nodes must not be empty). */
export function docFromPlainText(text) {
  const lines = String(text ?? '').split(/\r?\n/).map((l) => l.trimEnd()).filter((l) => l.trim() !== '');
  return doc(lines);
}
