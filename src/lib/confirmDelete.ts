import { Alert, Platform } from 'react-native';

type ConfirmDeleteCallback = () => void;
type ConfirmWindow = {
  confirm: (message: string) => boolean;
};

/**
 * Ask before a destructive delete on every supported platform.
 *
 * React Native's multi-button Alert is not implemented reliably on web, so
 * web uses the browser's synchronous confirmation dialog instead.
 */
export function confirmDelete(
  title: string,
  message: string,
  onConfirm: ConfirmDeleteCallback,
): void {
  if (Platform.OS === 'web') {
    const window = (globalThis as typeof globalThis & { window?: ConfirmWindow }).window;

    if (window?.confirm(`${title}\n\n${message}`)) {
      onConfirm();
    }

    return;
  }

  Alert.alert(title, message, [
    { text: '取消', style: 'cancel' },
    { text: '删除', style: 'destructive', onPress: onConfirm },
  ]);
}
