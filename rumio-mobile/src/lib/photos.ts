import { File } from "expo-file-system";
import * as ImagePicker from "expo-image-picker";
import { ActionSheetIOS, Alert, Linking, Platform } from "react-native";
import { tx } from "./i18n";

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
          options: [tx("Take photo", "Hacer foto"), tx("Choose from library", "Elegir de la galería"), tx("Cancel", "Cancelar")],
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
    Alert.alert(tx("Add a photo", "Añadir una foto"), undefined, [
      { text: tx("Take photo", "Hacer foto"), onPress: () => takePhoto().then(resolve, reject) },
      {
        text: tx("Choose from library", "Elegir de la galería"),
        onPress: () => fromLibrary().then(resolve, reject),
      },
      { text: tx("Cancel", "Cancelar"), style: "cancel", onPress: () => resolve(null) },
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
  const camera = err.kind === "camera";
  Alert.alert(
    camera ? tx("Camera access is off", "El acceso a la cámara está desactivado") : tx("Photos access is off", "El acceso a las fotos está desactivado"),
    camera
      ? tx("Enable camera access for Rumio in Settings to add a photo.", "Activa el acceso a la cámara para Rumio en Ajustes para añadir una foto.")
      : tx("Enable photo library access for Rumio in Settings to add a photo.", "Activa el acceso a las fotos para Rumio en Ajustes para añadir una foto."),
    [
      { text: tx("Not now", "Ahora no"), style: "cancel" },
      { text: tx("Open settings", "Abrir ajustes"), onPress: () => Linking.openSettings() },
    ],
  );
}
