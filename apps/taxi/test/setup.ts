import "@little-worlds/ui-kit/testing/jsdom-setup";

// without a log server the transport prints every event; whole shifts log hundreds
console.debug = () => {};
