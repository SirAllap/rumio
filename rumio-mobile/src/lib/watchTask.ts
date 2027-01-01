import * as BackgroundTask from "expo-background-task";
import * as TaskManager from "expo-task-manager";

import { checkOutings } from "./outingWatch";

/**
 * A few times a day, with the app closed, look at the forecast for what's
 * planned. Android decides the exact moment. Loaded from index.js because in the
 * background no screen is mounted, and the task has to exist all the same.
 */
const WATCH_TASK = "rumio-outing-watch";

if (!TaskManager.isTaskDefined(WATCH_TASK)) {
  TaskManager.defineTask(WATCH_TASK, async () => {
    await checkOutings();
    return BackgroundTask.BackgroundTaskResult.Success;
  });
}

export async function startOutingWatch(): Promise<void> {
  try {
    if (!(await TaskManager.isTaskRegisteredAsync(WATCH_TASK)))
      await BackgroundTask.registerTaskAsync(WATCH_TASK, { minimumInterval: 4 * 60 });
  } catch {
    // Not available here: it's still checked every time the app opens.
  }
}
