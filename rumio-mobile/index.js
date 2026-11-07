// App entry. darkMode must load first so it can remap stylesheet colours before
// any screen module creates its styles; then hand over to Expo Router.
import "./src/lib/darkMode";
import "expo-router/entry";
