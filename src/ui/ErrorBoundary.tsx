import { Component, ReactNode } from 'react';
import * as Updates from 'expo-updates';
import { Pressable, SafeAreaView, StyleSheet, Text, View } from 'react-native';

type ErrorBoundaryProps = {
  children: ReactNode;
};

type ErrorBoundaryState = {
  error: Error | null;
};

// Top-level boundary so an unexpected render error shows a recoverable screen
// instead of a raw red box / blank app.
export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { error };
  }

  handleReset = () => {
    this.setState({ error: null });
  };

  handleReload = async () => {
    try {
      await Updates.reloadAsync();
    } catch {
      // Reload is unavailable in the local preview runtime; reset instead.
      this.handleReset();
    }
  };

  render() {
    const { error } = this.state;

    if (!error) {
      return this.props.children;
    }

    return (
      <SafeAreaView style={styles.safeArea}>
        <View style={styles.card}>
          <Text style={styles.title}>应用出错了</Text>
          <Text style={styles.message}>
            页面遇到了一个意外问题，你的本地城市数据已经保存，不会丢失。
          </Text>
          <Text style={styles.detail} numberOfLines={4}>
            {error.message}
          </Text>
          <View style={styles.actions}>
            <Pressable
              accessibilityRole="button"
              onPress={this.handleReset}
              style={({ pressed }) => [styles.secondaryButton, pressed && styles.pressed]}
            >
              <Text style={styles.secondaryText}>重试</Text>
            </Pressable>
            <Pressable
              accessibilityRole="button"
              onPress={this.handleReload}
              style={({ pressed }) => [styles.primaryButton, pressed && styles.pressed]}
            >
              <Text style={styles.primaryText}>重启应用</Text>
            </Pressable>
          </View>
        </View>
      </SafeAreaView>
    );
  }
}

const styles = StyleSheet.create({
  safeArea: {
    alignItems: 'center',
    backgroundColor: '#eef3f8',
    flex: 1,
    justifyContent: 'center',
    padding: 20,
  },
  card: {
    backgroundColor: '#ffffff',
    borderColor: '#dde7f2',
    borderRadius: 8,
    borderWidth: 1,
    maxWidth: 360,
    padding: 18,
    width: '100%',
  },
  title: {
    color: '#152033',
    fontSize: 18,
    fontWeight: '900',
  },
  message: {
    color: '#48576b',
    fontSize: 14,
    fontWeight: '600',
    lineHeight: 21,
    marginTop: 10,
  },
  detail: {
    backgroundColor: '#f8fafc',
    borderColor: '#d8e2ee',
    borderLeftWidth: 3,
    borderRadius: 6,
    color: '#7a4c13',
    fontSize: 12,
    fontWeight: '700',
    lineHeight: 17,
    marginTop: 12,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  actions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 16,
  },
  secondaryButton: {
    alignItems: 'center',
    backgroundColor: '#e9eef6',
    borderRadius: 8,
    justifyContent: 'center',
    minHeight: 44,
    paddingHorizontal: 18,
  },
  secondaryText: {
    color: '#152033',
    fontSize: 14,
    fontWeight: '900',
  },
  primaryButton: {
    alignItems: 'center',
    backgroundColor: '#152033',
    borderRadius: 8,
    flex: 1,
    justifyContent: 'center',
    minHeight: 44,
  },
  primaryText: {
    color: '#ffffff',
    fontSize: 14,
    fontWeight: '900',
  },
  pressed: {
    opacity: 0.85,
  },
});
