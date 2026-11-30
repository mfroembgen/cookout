import { pageFocusOwner } from "../rules/page-focus-owner.js";
import { ruleTester } from "./rule-tester.js";

const errors = [{ messageId: "focus" }];

ruleTester.run("page-focus-owner", pageFocusOwner, {
  invalid: [
    { code: 'const shown = document.visibilityState === "visible";', errors },
    { code: "const focused = document.hasFocus();", errors },
    { code: "const focused = globalThis.document.hasFocus();", errors },
    { code: 'const shown = window.document["visibilityState"];', errors },
  ],
  valid: [
    { code: "const focused = page.focused();" },
    { code: "const shown = report.visibilityState;" },
    { code: "const focused = element.hasFocus;" },
  ],
});
