import { Pedometer } from "expo-sensors";

/**
 * Counts steps from the phone's step sensor while a walk is on. Asks for the
 * "physical activity" permission the first time (Android 10+). Resolves to a
 * stop function, or null when there's no sensor or the permission is refused —
 * the summary then estimates steps from the distance.
 *
 * On Android the sensor is cumulative: steps taken while the screen is off or
 * the app is in the background show up when it comes back, as long as the app
 * wasn't closed.
 */
export async function startStepCounter(onSteps: (stepsSinceStart: number) => void): Promise<(() => void) | null> {
  try {
    if (!(await Pedometer.isAvailableAsync())) return null;
    let perm = await Pedometer.getPermissionsAsync();
    if (!perm.granted && perm.canAskAgain) perm = await Pedometer.requestPermissionsAsync();
    if (!perm.granted) return null;
    const sub = Pedometer.watchStepCount((r) => onSteps(r.steps));
    return () => sub.remove();
  } catch {
    return null;
  }
}
