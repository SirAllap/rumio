import { Stack, useLocalSearchParams } from "expo-router";

import { FollowList } from "@/components/FollowList";

export default function FollowingScreen() {
  const { username } = useLocalSearchParams<{ username: string }>();
  return (
    <>
      <Stack.Screen options={{ title: `${username} is following` }} />
      <FollowList username={username} kind="following" />
    </>
  );
}
