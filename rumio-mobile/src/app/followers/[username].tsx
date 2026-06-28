import { Stack, useLocalSearchParams } from "expo-router";

import { FollowList } from "@/components/FollowList";

export default function FollowersScreen() {
  const { username } = useLocalSearchParams<{ username: string }>();
  return (
    <>
      <Stack.Screen options={{ title: `${username}'s followers` }} />
      <FollowList username={username} kind="followers" />
    </>
  );
}
