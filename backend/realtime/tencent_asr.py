"""
Tencent Cloud Realtime ASR Integration
腾讯云实时语音识别集成
"""

import asyncio
import json
import hmac
import hashlib
import base64
import time
from typing import Optional, Dict, Any
import websockets
import logging

from config import settings

logger = logging.getLogger(__name__)


class TencentRealtimeASR:
    """
    Tencent Cloud Realtime ASR Client
    使用腾讯云实时语音识别 WebSocket API

    文档: https://cloud.tencent.com/document/product/1093/48982
    """

    def __init__(self):
        self.appid = settings.tencent_appid
        self.secret_id = settings.tencent_secret_id
        self.secret_key = settings.tencent_secret_key
        self.engine_model_type = "16k_zh"  # 16k 中文通用模型
        self.websocket = None
        self.voice_id = None
        self.text_queue = asyncio.Queue()
        self.is_connected = False

    def _generate_signature(self, voice_id: str) -> str:
        """
        生成鉴权签名

        Args:
            voice_id: 语音识别请求唯一标识

        Returns:
            Base64 编码的签名
        """
        timestamp = int(time.time())
        expired = timestamp + 24 * 60 * 60  # 24小时过期

        # 拼接签名原文字符串
        signature_str = (
            f"asr.cloud.tencent.com/asr/v2/{self.appid}"
            f"?expired={expired}&timestamp={timestamp}&voice_id={voice_id}"
        )

        # 使用 SecretKey 对签名原文进行 HmacSHA1 加密
        signature = hmac.new(
            self.secret_key.encode('utf-8'),
            signature_str.encode('utf-8'),
            hashlib.sha1
        ).digest()

        # Base64 编码
        signature_base64 = base64.b64encode(signature).decode('utf-8')

        return signature_base64

    async def connect(self, voice_id: str = None):
        """
        连接到腾讯云实时语音识别服务

        Args:
            voice_id: 语音识别请求唯一标识，如果不提供则自动生成
        """
        if voice_id is None:
            voice_id = f"session_{int(time.time() * 1000)}"

        self.voice_id = voice_id
        signature = self._generate_signature(voice_id)

        timestamp = int(time.time())
        expired = timestamp + 24 * 60 * 60

        # 构建 WebSocket URL
        ws_url = (
            f"wss://asr.cloud.tencent.com/asr/v2/{self.appid}"
            f"?expired={expired}"
            f"&timestamp={timestamp}"
            f"&voice_id={voice_id}"
            f"&engine_model_type={self.engine_model_type}"
            f"&voice_format=1"  # 1: pcm
            f"&secretid={self.secret_id}"
            f"&signature={signature}"
        )

        try:
            self.websocket = await websockets.connect(ws_url)
            self.is_connected = True
            logger.info(f"Connected to Tencent ASR service, voice_id: {voice_id}")

            # 启动接收消息的任务
            asyncio.create_task(self._receive_messages())

        except Exception as e:
            logger.error(f"Failed to connect to Tencent ASR: {e}")
            self.is_connected = False
            raise

    async def _receive_messages(self):
        """接收来自腾讯云的识别结果"""
        try:
            async for message in self.websocket:
                data = json.loads(message)

                # 处理不同类型的消息
                code = data.get("code")

                if code == 0:
                    # 识别成功
                    result = data.get("result", {})
                    voice_text_str = result.get("voice_text_str", "")
                    slice_type = result.get("slice_type", 0)

                    if voice_text_str:
                        # slice_type: 0-一段话开始，1-一段话结束，2-中间结果
                        await self.text_queue.put({
                            "text": voice_text_str,
                            "is_final": slice_type == 1,
                            "start": result.get("start_time", 0) / 1000,  # 转为秒
                            "end": result.get("end_time", 0) / 1000,
                        })
                        logger.debug(f"ASR result: {voice_text_str} (final: {slice_type == 1})")

                elif code == 4008:
                    # 语音识别结束
                    logger.info("ASR session ended normally")
                    break

                else:
                    # 错误
                    logger.error(f"ASR error: code={code}, message={data.get('message')}")

        except websockets.exceptions.ConnectionClosed:
            logger.info("ASR WebSocket connection closed")
        except Exception as e:
            logger.error(f"Error receiving ASR messages: {e}", exc_info=True)
        finally:
            self.is_connected = False

    async def send_audio(self, data: bytes):
        """
        发送音频数据到腾讯云

        Args:
            data: PCM 格式音频数据 (16kHz, 16bit, mono)
        """
        if not self.is_connected or self.websocket is None:
            logger.warning("ASR not connected, cannot send audio")
            return

        try:
            await self.websocket.send(data)
        except Exception as e:
            logger.error(f"Failed to send audio to ASR: {e}")
            self.is_connected = False

    async def get_text(self) -> Optional[Dict[str, Any]]:
        """
        获取识别的文本结果

        Returns:
            dict with keys: text (str), is_final (bool), start (float), end (float)
            or None if no text available
        """
        try:
            return await asyncio.wait_for(self.text_queue.get(), timeout=0.1)
        except asyncio.TimeoutError:
            return None

    async def disconnect(self):
        """断开连接"""
        if self.websocket and self.is_connected:
            try:
                # 发送结束标识
                await self.websocket.send(json.dumps({"type": "end"}))
                await self.websocket.close()
                logger.info("Disconnected from Tencent ASR")
            except Exception as e:
                logger.error(f"Error disconnecting from ASR: {e}")
            finally:
                self.is_connected = False
