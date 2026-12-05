const message = "Use Select from @parfocal/ui/components/select instead of the native <select>.";

const rule = {
  meta: { type: "problem", schema: [] },
  create(context) {
    return {
      JSXOpeningElement(node) {
        if (node.name.type === "JSXIdentifier" && node.name.name === "select") {
          context.report({ node, message });
        }
      },
    };
  },
};

export default {
  meta: { name: "parfocal-ui" },
  rules: { "no-native-select": rule },
};
