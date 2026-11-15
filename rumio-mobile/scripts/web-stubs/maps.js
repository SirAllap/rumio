// Test-only stub (see metro.config.js): react-native-maps is native-only.
const React = require("react");
const { View } = require("react-native");
const Box = React.forwardRef((p, ref) => {
  React.useImperativeHandle(ref, () => ({ animateCamera() {}, fitToCoordinates() {}, animateToRegion() {} }));
  return React.createElement(View, { style: [{ backgroundColor: "#dfe8dc", minHeight: 120 }, p.style] }, p.children);
});
const Nothing = () => null;
module.exports = { __esModule: true, default: Box, Marker: Nothing, Polyline: Nothing, Callout: Nothing, Circle: Nothing, Heatmap: Nothing, LocalTile: Nothing, UrlTile: Nothing };
