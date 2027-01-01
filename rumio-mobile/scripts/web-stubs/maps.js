// Test-only stub (see metro.config.js): react-native-maps is native-only. Draws
// the lines and markers on a plain background, fitted to what's on the map, so
// layouts with a map can be reviewed in the browser.
const React = require("react");
const { View, Pressable } = require("react-native");
const Ctx = React.createContext(null);
const BOX = { w: 400, h: 400 };
const flat = (p) => ({ x: p.longitude * Math.cos((36.7 * Math.PI) / 180), y: -p.latitude });
const Box = React.forwardRef((p, ref) => {
  React.useImperativeHandle(ref, () => ({ animateCamera() {}, fitToCoordinates() {}, animateToRegion() {}, setCamera() {}, getCamera: async () => ({}) }));
  const [size, setSize] = React.useState(BOX);
  const [lines, setLines] = React.useState({});
  const [marks, setMarks] = React.useState({});
  const add = React.useCallback((id, pts) => setLines((l) => ({ ...l, [id]: pts })), []);
  const addMark = React.useCallback((id, pt) => setMarks((l) => ({ ...l, [id]: pt })), []);
  const pts = (Object.values(lines).flat().length ? Object.values(lines).flat() : Object.values(marks)).filter(Boolean).map(flat);
  const xs = pts.map((q) => q.x), ys = pts.map((q) => q.y);
  const min = { x: Math.min(...xs), y: Math.min(...ys) }, max = { x: Math.max(...xs), y: Math.max(...ys) };
  const k = pts.length ? Math.min((size.w - 70) / (max.x - min.x || 0.01), (size.h - 70) / (max.y - min.y || 0.01)) : 1;
  const project = (c) => {
    const q = flat(c);
    return { x: size.w / 2 + (q.x - (min.x + max.x) / 2) * k, y: size.h / 2 + (q.y - (min.y + max.y) / 2) * k };
  };
  return React.createElement(
    View,
    {
      style: [{ backgroundColor: "#dfe8dc", minHeight: 120, overflow: "hidden" }, p.style],
      onLayout: (e) => setSize({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height }),
    },
    React.createElement(Ctx.Provider, { value: { add, addMark, project, ready: pts.length > 0, size } }, p.children),
  );
});
const Polyline = ({ coordinates = [], strokeColor = "#000", strokeWidth = 2 }) => {
  const c = React.useContext(Ctx);
  const id = React.useId();
  const key = coordinates.length + ":" + JSON.stringify(coordinates[0] || "");
  React.useEffect(() => {
    c && c.add(id, coordinates);
    return () => c && c.add(id, []);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  if (!c || !c.ready) return null;
  const points = coordinates.map((q) => { const s = c.project(q); return s.x + "," + s.y; }).join(" ");
  return React.createElement(
    "svg",
    { width: c.size.w, height: c.size.h, style: { position: "absolute", left: 0, top: 0, pointerEvents: "none" } },
    React.createElement("polyline", { points, fill: "none", stroke: strokeColor, strokeWidth, strokeLinejoin: "round" }),
  );
};
const Marker = ({ coordinate, children, onPress, anchor }) => {
  const c = React.useContext(Ctx);
  const id = React.useId();
  const key = JSON.stringify(coordinate || "");
  React.useEffect(() => {
    c && c.addMark(id, coordinate);
    return () => c && c.addMark(id, null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  if (!c || !c.ready || !coordinate) return null;
  const s = c.project(coordinate);
  const a = anchor || { x: 0.5, y: 1 };
  return React.createElement(
    Pressable,
    {
      onPress: (e) => onPress && onPress({ stopPropagation() {}, nativeEvent: e.nativeEvent }),
      style: { position: "absolute", left: s.x, top: s.y, transform: `translate(${-a.x * 100}%, ${-a.y * 100}%)` },
    },
    children || React.createElement(View, { style: { width: 14, height: 14, borderRadius: 7, backgroundColor: "#bf4e2a" } }),
  );
};
const Nothing = () => null;
module.exports = { __esModule: true, default: Box, Marker, Polyline, Callout: Nothing, Circle: Nothing, Heatmap: Nothing, LocalTile: Nothing, UrlTile: Nothing };
