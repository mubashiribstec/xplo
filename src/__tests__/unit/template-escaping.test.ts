import { describe, it, expect } from "vitest";
import { renderTemplate, renderTemplateHtml } from "@/verticals/jobs/ats/template-vars";

describe("ATS email templates", () => {
  it("escapes the employer-written body, not only the variables", () => {
    const html = renderTemplateHtml('<a href="https://evil.example">Log in</a> {{candidate.name}}', {
      "candidate.name": "<b>Ali</b>",
    });
    expect(html).not.toContain("<a ");
    expect(html).not.toContain("<b>");
    expect(html).toContain("&lt;a href=&quot;https://evil.example&quot;&gt;");
    expect(html).toContain("&lt;b&gt;Ali&lt;/b&gt;");
  });

  it("turns line breaks into <br> after escaping", () => {
    expect(renderTemplateHtml("Hi {{candidate.name}},\nThanks", { "candidate.name": "Sara" })).toBe("Hi Sara,<br>Thanks");
  });

  it("leaves plain-text rendering (subjects) unescaped", () => {
    expect(renderTemplate("Re: {{job.title}}", { "job.title": "R&D Lead" })).toBe("Re: R&D Lead");
  });
});
