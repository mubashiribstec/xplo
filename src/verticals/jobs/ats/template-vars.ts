export type TemplateVars = {
  "candidate.name"?: string;
  "candidate.email"?: string;
  "job.title"?: string;
  "company.name"?: string;
  "sender.name"?: string;
  [key: string]: string | undefined;
};

// Plain-text rendering (use for subject lines)
export function renderTemplate(template: string, vars: TemplateVars): string {
  return template.replace(/\{\{([\w.]+)\}\}/g, (_, key: string) => vars[key] ?? "");
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

// HTML-safe rendering for email bodies. The template is written by an
// employer and sent from the platform's own address, so it is escaped as well
// as the variables: an employer writes text, not HTML, and cannot plant links
// or forms in mail that looks like it came from us. Line breaks become <br>.
export function renderTemplateHtml(template: string, vars: TemplateVars): string {
  const escaped: TemplateVars = {};
  for (const key of Object.keys(vars)) {
    escaped[key] = vars[key] != null ? escapeHtml(vars[key]!) : undefined;
  }
  return renderTemplate(escapeHtml(template), escaped).replace(/\r?\n/g, "<br>");
}
