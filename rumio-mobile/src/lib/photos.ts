import { File } from "expo-file-system";
import * as ImagePicker from "expo-image-picker";
import { ActionSheetIOS, Alert, Linking, Platform } from "react-native";

/** A picked image, shaped for React Native's FormData file descriptor. */
export interface PickedPhoto {
  uri: string;
  name: string;
  type: string;
}

/** Thrown when the user has permanently denied camera/library access. */
export class PhotoPermissionError extends Error {
  constructor(public kind: "camera" | "library") {
    super(`${kind} permission denied`);
  }
}

function toPicked(result: ImagePicker.ImagePickerResult): PickedPhoto | null {
  if (result.canceled || !result.assets?.length) return null;
  const asset = result.assets[0];
  const fallback = asset.uri.split("/").pop() || `photo-${Date.now()}.jpg`;
  return {
    uri: asset.uri,
    name: asset.fileName ?? fallback,
    type: asset.mimeType ?? "image/jpeg",
  };
}

async function fromLibrary(): Promise<PickedPhoto | null> {
  const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!perm.granted) throw new PhotoPermissionError("library");
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ["images"],
    quality: 0.8,
  });
  return toPicked(result);
}

export async function takePhoto(): Promise<PickedPhoto | null> {
  const perm = await ImagePicker.requestCameraPermissionsAsync();
  if (!perm.granted) throw new PhotoPermissionError("camera");
  const result = await ImagePicker.launchCameraAsync({ quality: 0.8 });
  return toPicked(result);
}

/**
 * Present a "Take photo / Choose from library" chooser and return the selected
 * image, or null if the user cancels. Throws PhotoPermissionError when access
 * is permanently denied so the caller can route the user to Settings.
 */
export function choosePhoto(): Promise<PickedPhoto | null> {
  if (Platform.OS === "ios") {
    return new Promise((resolve, reject) => {
      ActionSheetIOS.showActionSheetWithOptions(
        {
          options: ["Take photo", "Choose from library", "Cancel"],
          cancelButtonIndex: 2,
        },
        (index) => {
          if (index === 0) takePhoto().then(resolve, reject);
          else if (index === 1) fromLibrary().then(resolve, reject);
          else resolve(null);
        },
      );
    });
  }
  // Android / web: a simple alert with the same choices.
  return new Promise((resolve, reject) => {
    Alert.alert("Add a photo", undefined, [
      { text: "Take photo", onPress: () => takePhoto().then(resolve, reject) },
      {
        text: "Choose from library",
        onPress: () => fromLibrary().then(resolve, reject),
      },
      { text: "Cancel", style: "cancel", onPress: () => resolve(null) },
    ]);
  });
}

/** Turn a picked photo into a multipart FormData payload for upload. */
export function photoFormData(photo: PickedPhoto, field = "photo"): FormData {
  const form = new FormData();
  // Append a real File (which is a Blob) rather than a legacy {uri,name,type}
  // descriptor — Expo SDK 56's networking rejects the latter with
  // "Unsupported FormDataPart implementation", failing every photo upload.
  form.append(field, new File(photo.uri) as unknown as Blob, photo.name);
  return form;
}

/** Show a friendly prompt that sends the user to app settings to grant access. */
export function explainPermission(err: PhotoPermissionError): void {
  const what = err.kind === "camera" ? "camera" : "photo library";
  Alert.alert(
    `${err.kind === "camera" ? "Camera" : "Photos"} access is off`,
    `Enable ${what} access for Rumio in Settings to add a photo.`,
    [
      { text: "Not now", style: "cancel" },
      { text: "Open settings", onPress: () => Linking.openSettings() },
    ],
  );
}
