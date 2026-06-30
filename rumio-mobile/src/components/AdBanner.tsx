import { useState } from "react";
import { StyleSheet, View } from "react-native";

import { bannerUnitId, getAds } from "@/lib/ads";
import { usePremium } from "@/lib/premium";
import { colors, spacing } from "@/lib/theme";

/**
 * Adaptive AdMob banner, shown to free users only. Renders nothing for Premium
 * members, when the native ad module isn't available, or if the ad fails to
 * load — so it never leaves an empty grey gap or crashes a screen.
 */
export function AdBanner() {
  const isPremium = usePremium();
  const [failed, setFailed] = useState(false);
  const ads = getAds();

  if (isPremium || failed || !ads?.BannerAd) return null;

  const { BannerAd, BannerAdSize } = ads;

  return (
    <View style={styles.wrap}>
      <BannerAd
        unitId={bannerUnitId()}
        size={BannerAdSize.ANCHORED_ADAPTIVE_BANNER}
        requestOptions={{ requestNonPersonalizedAdsOnly: true }}
        onAdFailedToLoad={() => setFailed(true)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: spacing.sm,
    backgroundColor: colors.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    marginBottom: spacing.lg,
    overflow: "hidden",
  },
});
