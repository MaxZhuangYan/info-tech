import React, { useEffect, useState } from 'react';
import { View, Text, ActivityIndicator, FlatList, StyleSheet, TouchableOpacity, Alert } from 'react-native';
import { fetchSessionDetail } from '../api/client';
import { SessionDetailResponse, Utterance } from '../types';
import { RouteProp, useRoute } from '@react-navigation/native';
import { RootStackParamList } from '../types/navigation';
import { Audio } from 'expo-av';

export default function SessionDetailScreen() {
  const route = useRoute<RouteProp<RootStackParamList, 'SessionDetail'>>();
  const { sessionId } = route.params;
  const [data, setData] = useState<SessionDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    const load = async () => {
      try {
        const res = await fetchSessionDetail(sessionId);
        setData(res);
      } catch (e: any) {
        Alert.alert('加载失败', e?.message || '请检查网络');
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [sessionId]);

  const playAudio = async () => {
    if (!data?.audio_path || !data.audio_path.startsWith('http')) {
      Alert.alert('提示', '音频路径不可用');
      return;
    }
    try {
      setPlaying(true);
      const { sound } = await Audio.Sound.createAsync({ uri: data.audio_path });
      await sound.playAsync();
      sound.setOnPlaybackStatusUpdate((status) => {
        if (!status.isLoaded || !status.isPlaying) {
          setPlaying(false);
          sound.unloadAsync();
        }
      });
    } catch (e) {
      setPlaying(false);
      Alert.alert('播放失败', '无法播放音频，请确认音频路径可访问');
    }
  };

  const renderUtterance = ({ item }: { item: Utterance }) => (
    <View style={[styles.utter, item.harmful_flag && styles.harmful]}>
      <Text style={styles.utterHeader}>
        {item.speaker} [{item.start.toFixed(1)}s - {item.end.toFixed(1)}s]
      </Text>
      <Text>{item.text}</Text>
      {item.harmful_flag && <Text style={styles.warn}>⚠ 有害</Text>}
    </View>
  );

  if (loading) {
    return (
      <View style={styles.center}>
        <ActivityIndicator />
      </View>
    );
  }

  if (!data) {
    return (
      <View style={styles.center}>
        <Text>未找到会话</Text>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Text style={styles.title}>会话 {data.session_id.slice(0, 8)}...</Text>
        <Text>设备: {data.device_id}</Text>
        <Text>开始: {new Date(data.start_time).toLocaleString()}</Text>
        {data.end_time && <Text>结束: {new Date(data.end_time).toLocaleString()}</Text>}
        <Text style={{ color: data.harmful_count > 0 ? '#c00' : '#090' }}>
          有害句数: {data.harmful_count}
        </Text>
        <TouchableOpacity style={styles.playBtn} onPress={playAudio} disabled={playing}>
          <Text style={{ color: '#fff' }}>{playing ? '播放中...' : '播放音频'}</Text>
        </TouchableOpacity>
      </View>
      <FlatList
        data={data.utterances}
        keyExtractor={(item) => item.id}
        renderItem={renderUtterance}
        contentContainerStyle={{ paddingBottom: 30 }}
        ListEmptyComponent={<Text style={styles.empty}>暂无转写</Text>}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, padding: 12 },
  center: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  header: { marginBottom: 12, gap: 4 },
  title: { fontSize: 18, fontWeight: '700' },
  playBtn: {
    marginTop: 8,
    backgroundColor: '#007AFF',
    padding: 10,
    borderRadius: 8,
    alignItems: 'center',
  },
  utter: {
    padding: 10,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#eee',
    marginBottom: 8,
    backgroundColor: '#fff',
  },
  harmful: {
    borderColor: '#f5c2c0',
    backgroundColor: '#fff5f5',
  },
  utterHeader: { fontWeight: '700', marginBottom: 4 },
  warn: { color: '#c00', marginTop: 4 },
  empty: { textAlign: 'center', color: '#666', marginTop: 20 },
});
