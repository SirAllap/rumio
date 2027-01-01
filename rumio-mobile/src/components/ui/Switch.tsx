import { Platform, Switch as RNSwitch, type SwitchProps } from "react-native";

import { colors } from "@/lib/theme";

/** The app's switch: brand track and white thumb everywhere. */
export function Switch(props: SwitchProps) {
  // Only react-native-web reads activeThumbColor (its default is teal).
  const web = Platform.OS === "web" ? { activeThumbColor: "#ffffff" } : null;
  return <RNSwitch trackColor={{ true: colors.primary, false: colors.borderStrong }} thumbColor="#ffffff" {...web} {...props} />;
}
