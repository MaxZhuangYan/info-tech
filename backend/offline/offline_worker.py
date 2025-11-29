import logging
from typing import List, Dict, Any
from sqlmodel import Session as DBSession
from models import Utterance, engine
from realtime.harmful_rules import is_harmful
from offline.tencent_offline_asr import TencentOfflineASR
from config import settings

logger = logging.getLogger(__name__)


class OfflineProcessor:
    """
    Offline ASR and speaker diarization processor.

    In production, this would:
    1. Call offline ASR API (e.g., Alibaba, Tencent) for better accuracy
    2. Call speaker diarization API to separate speakers
    3. Store results in database

    For MVP, this is a placeholder with hooks for integration.
    """

    def __init__(self):
        self.tencent_asr = TencentOfflineASR()

    def process(self, audio_path: str, session_id: str) -> List[Dict[str, Any]]:
        """
        Process recorded audio file with offline ASR and diarization

        Args:
            audio_path: Path to audio file
            session_id: Session identifier

        Returns:
            List of utterances with format:
            [
                {
                    "start": 0.0,
                    "end": 3.5,
                    "speaker": "A",
                    "text": "..."
                },
                ...
            ]
        """
        logger.info(f"Starting offline processing for {audio_path}")

        # 使用腾讯云录音文件识别 + 说话人分离
        try:
            # 注意：audio_path 需要是可公开访问的 URL
            # 在实际部署中，需要先将文件上传到腾讯云对象存储（COS）
            # 或其他可公开访问的存储服务
            if audio_path.startswith("http"):
                # 如果已经是 URL，直接使用
                utterances = self.tencent_asr.process(audio_path)
            else:
                # 本地文件，尝试上传到 COS 后处理
                logger.info(f"Local audio file detected, attempting COS upload: {audio_path}")

                # 检查是否配置了 COS
                cos_enabled = hasattr(settings, 'tencent_cos_bucket') and settings.tencent_cos_bucket

                if cos_enabled:
                    # 上传到 COS 并获取 URL
                    try:
                        from offline.cos_uploader import COSUploader
                        uploader = COSUploader()
                        # 使用配置中的预签名URL设置
                        use_presigned = getattr(settings, 'tencent_cos_use_presigned_url', True)
                        audio_url = uploader.upload_file(audio_path, use_presigned_url=use_presigned)
                        logger.info(f"Uploaded to COS: {audio_url}")

                        # 使用 URL 进行 ASR 识别
                        utterances = self.tencent_asr.process(audio_url)
                    except Exception as e:
                        logger.error(f"COS upload failed: {e}", exc_info=True)
                        logger.warning("Falling back to placeholder data")
                        utterances = self._placeholder_processing(audio_path)
                else:
                    # COS 未配置，使用占位数据
                    logger.warning(f"COS not configured, using placeholder data: {audio_path}")
                    logger.info("To enable real ASR processing, configure COS settings in backend/config/settings.py")
                    utterances = self._placeholder_processing(audio_path)

            # Save to database
            self._save_utterances(session_id, utterances)

            logger.info(f"Completed offline processing for {session_id}")
            return utterances

        except Exception as e:
            logger.error(f"Offline processing failed: {e}", exc_info=True)
            # 失败时返回占位数据
            utterances = self._placeholder_processing(audio_path)
            self._save_utterances(session_id, utterances)
            return utterances

    def _placeholder_processing(self, audio_path: str) -> List[Dict[str, Any]]:
        """
        Placeholder for offline processing

        In production, replace with actual API calls
        """
        # Return example data structure
        return [
            {
                "start": 0.0,
                "end": 2.5,
                "speaker": "A",
                "text": "示例文本 - 家长说话"
            },
            {
                "start": 2.5,
                "end": 5.0,
                "speaker": "B",
                "text": "示例文本 - 孩子回应"
            }
        ]

    def _call_alibaba_asr(self, audio_path: str) -> List[Dict[str, Any]]:
        """
        Placeholder for Alibaba Cloud ASR integration

        Implementation would:
        1. Upload audio file or send via API
        2. Get transcription with timestamps
        3. Return list of utterances
        """
        # TODO: Implement Alibaba Cloud ASR API call
        # Example using Alibaba Cloud SDK:
        # from aliyunsdkcore.client import AcsClient
        # from aliyunsdknls_filetrans.request.v20180817 import ...
        pass

    def _call_speaker_diarization(
        self,
        audio_path: str,
        utterances: List[Dict[str, Any]]
    ) -> List[Dict[str, Any]]:
        """
        Placeholder for speaker diarization integration

        Implementation would:
        1. Call speaker diarization API
        2. Merge results with ASR utterances
        3. Return utterances with speaker labels
        """
        # TODO: Implement speaker diarization
        # Options:
        # - Alibaba Cloud speaker diarization
        # - Tencent Cloud
        # - Azure Cognitive Services
        # - Self-hosted pyannote.audio
        pass

    def _save_utterances(self, session_id: str, utterances: List[Dict[str, Any]]):
        """
        Save utterances to database

        Args:
            session_id: Session identifier
            utterances: List of utterance dictionaries
        """
        with DBSession(engine) as db:
            for utt_data in utterances:
                text = utt_data.get("text", "")
                harmful = is_harmful(text)

                utterance = Utterance(
                    session_id=session_id,
                    start=utt_data.get("start", 0.0),
                    end=utt_data.get("end", 0.0),
                    speaker=utt_data.get("speaker", "A"),
                    text=text,
                    harmful_flag=harmful,
                )

                db.add(utterance)

            db.commit()

        logger.info(f"Saved {len(utterances)} utterances for session {session_id}")
