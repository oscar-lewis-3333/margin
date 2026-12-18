// Imported first by every test file: js/name.js reads window.APP_NAME, which Node does not have.
globalThis.window ??= { APP_NAME: "Margin" };
