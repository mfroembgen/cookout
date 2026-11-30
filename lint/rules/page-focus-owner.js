const READS = new Set(["visibilityState", "hasFocus"]);

function nameOf(node) {
  if (node.type === "Identifier") {
    return node.name;
  }
  if (node.type === "Literal" && typeof node.value === "string") {
    return node.value;
  }
  return null;
}

function isDocument(node) {
  if (node.type === "Identifier") {
    return node.name === "document";
  }
  return node.type === "MemberExpression" && nameOf(node.property) === "document";
}

const pageFocusOwner = {
  create(context) {
    return {
      MemberExpression(node) {
        if (READS.has(nameOf(node.property)) && isDocument(node.object)) {
          context.report({ data: { read: nameOf(node.property) }, messageId: "focus", node });
        }
      },
    };
  },
  meta: {
    messages: {
      focus:
        "Only app/modules/page-focus reads document.{{read}}. Ask the page-focus store (createPageFocus) whether the page is visible and focused instead.",
    },
    schema: [],
    type: "problem",
  },
};

export { pageFocusOwner };
