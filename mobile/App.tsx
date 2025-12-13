import React from 'react';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { ActivityIndicator, View } from 'react-native';
import { AuthProvider, useAuth } from './src/context/AuthContext';
import LoginScreen from './src/screens/LoginScreen';
import SessionsScreen from './src/screens/SessionsScreen';
import SessionDetailScreen from './src/screens/SessionDetailScreen';
import UploadScreen from './src/screens/UploadScreen';
import UploadStatusScreen from './src/screens/UploadStatusScreen';
import { RootStackParamList } from './src/types/navigation';

const Stack = createNativeStackNavigator<RootStackParamList>();

function Router() {
  const { token, loading } = useAuth();

  if (loading) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center' }}>
        <ActivityIndicator />
      </View>
    );
  }

  return (
    <NavigationContainer>
      <Stack.Navigator>
        {token ? (
          <>
            <Stack.Screen name="Sessions" component={SessionsScreen} options={{ title: '会话列表' }} />
            <Stack.Screen name="SessionDetail" component={SessionDetailScreen} options={{ title: '会话详情' }} />
            <Stack.Screen name="Upload" component={UploadScreen} options={{ title: '上传音频' }} />
            <Stack.Screen name="UploadStatus" component={UploadStatusScreen} options={{ title: '处理中' }} />
          </>
        ) : (
          <Stack.Screen name="Login" component={LoginScreen} options={{ title: '登录', headerShown: false }} />
        )}
      </Stack.Navigator>
    </NavigationContainer>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <Router />
    </AuthProvider>
  );
}
