"""
Tencent Cloud Offline ASR with Speaker Diarization
腾讯云录音文件识�?+ 说话人分�?"""

import logging
import time
import json
from typing import List, Dict, Any
from tencentcloud.common import credential
from tencentcloud.common.profile.client_profile import ClientProfile
from tencentcloud.common.profile.http_profile import HttpProfile
from tencentcloud.asr.v20190614 import asr_client, models

from config import settings
from realtime.harmful_rules import is_harmful

logger = logging.getLogger(__name__)


class TencentOfflineASR:
    """
    腾讯云录音文件识�?+ 说话人分�?
    文档:
    - 录音文件识别: https://cloud.tencent.com/document/product/1093/37823
    - 说话人分�? https://cloud.tencent.com/document/product/1093/52097
    """

    def __init__(self):
        cred = credential.Credential(
            settings.tencent_secret_id,
            settings.tencent_secret_key
        )

        http_profile = HttpProfile()
        http_profile.endpoint = "asr.tencentcloudapi.com"

        client_profile = ClientProfile()
        client_profile.httpProfile = http_profile

        self.client = asr_client.AsrClient(cred, settings.tencent_asr_region, client_profile)

    def create_recognition_task(self, audio_path: str) -> str:
        """
        创建录音文件识别任务

        Args:
            audio_path: 音频文件路径（需要先上传到腾讯云对象存储�?
        Returns:
            task_id: 任务 ID
        """
        try:
            req = models.CreateRecTaskRequest()
            params = {
                "EngineModelType": "16k_zh",  # 16k中文通用模型
                "ChannelNum": 1,  # 单声�?                "ResTextFormat": 0,  # 识别结果文本编码方式�?: 详细结果，包含词级别时间戳）
                "SourceType": 0,  # 音频来源�?: 音频 URL�?                "Url": audio_path,  # 需要是可访问的 URL
                "SpeakerDiarization": 1,  # 开启说话人分离
                "SpeakerNumber": 0,  # 说话人数量（0: 自动检测）
                "FilterDirty": 0,  # 不过滤脏�?                "FilterModal": 0,  # 不过滤语气词（保�?�?�?�?等）
                "FilterPunc": 0,  # 不过滤标�?                "ConvertNumMode": 1,  # 将数字转为阿拉伯数字
            }
            req.from_json_string(json.dumps(params))

            resp = self.client.CreateRecTask(req)
            result = json.loads(resp.to_json_string())

            task_id = result['Data']['TaskId']
            logger.info(f"Created ASR task: {task_id}")
            return task_id

        except Exception as e:
            logger.error(f"Failed to create ASR task: {e}", exc_info=True)
            raise

    def query_recognition_result(self, task_id: str) -> Dict[str, Any]:
        """
        查询识别任务结果

        Args:
            task_id: 任务 ID

        Returns:
            识别结果
        """
        try:
            req = models.DescribeTaskStatusRequest()
            params = {
                "TaskId": task_id
            }
            req.from_json_string(json.dumps(params))

            resp = self.client.DescribeTaskStatus(req)
            result = json.loads(resp.to_json_string())

            return result['Data']

        except Exception as e:
            logger.error(f"Failed to query ASR result: {e}", exc_info=True)
            raise

    def wait_for_completion(self, task_id: str, max_wait: int = 600) -> Dict[str, Any]:
        """
        等待任务完成

        Args:
            task_id: 任务 ID
            max_wait: 最大等待时间（秒）

        Returns:
            识别结果
        """
        start_time = time.time()

        while True:
            result = self.query_recognition_result(task_id)
            status = result.get('Status', 0)

            if status == 2:
                # 成功
                logger.info(f"ASR task {task_id} completed successfully")
                return result
            elif status == 3:
                # 失败
                error_msg = result.get('ErrorMsg', 'Unknown error')
                logger.error(f"ASR task {task_id} failed: {error_msg}")
                raise Exception(f"ASR task failed: {error_msg}")
            elif time.time() - start_time > max_wait:
                # 超时
                logger.error(f"ASR task {task_id} timed out")
                raise Exception("ASR task timed out")
            else:
                # 进行�?                logger.info(f"ASR task {task_id} in progress... status={status}")
                time.sleep(5)  # �?秒查询一�?
    def parse_result(self, result: Dict[str, Any]) -> List[Dict[str, Any]]:
        """
        解析识别结果

        Args:
            result: 原始识别结果

        Returns:
            标准格式�?utterance 列表
        """
        utterances = []

        result_text = result.get('Result', '')
        if not result_text:
            logger.warning("No recognition result found")
            return utterances

        # 解析结果详情
        result_detail_raw = result.get('ResultDetail')

        if result_detail_raw is None:
            # ResultDetail 为空�?解析 Result 字段
            # 格式: [起始:结束,说话人ID] 文本
            logger.info("Parsing Result field (ResultDetail is None)")

            import re
            # 匹配格式: [0:0.820,0:3.290,0]  文本内容
            pattern = r'\[0:([\d.]+),0:([\d.]+),(\d+)\]\s+(.+?)(?=\n\[|$)'
            matches = re.findall(pattern, result_text, re.DOTALL)

            for match in matches:
                start_time = float(match[0])
                end_time = float(match[1])
                speaker_id = int(match[2])
                text = match[3].strip()

                # 说话人标�? 0 -> A, 1 -> B
                speaker = chr(65 + speaker_id)

                utterances.append({
                    "start": start_time,
                    "end": end_time,
                    "speaker": speaker,
                    "text": text,
                    "harmful_flag": is_harmful(text)
                })

            logger.info(f"Parsed {len(utterances)} utterances from Result field")
            return utterances

        # �?ResultDetail 时使用详细解析逻辑
        # ResultDetail 可能�?JSON 字符串或已经�?list
        if isinstance(result_detail_raw, str):
            result_detail = json.loads(result_detail_raw)
        else:
            result_detail = result_detail_raw

        for segment in result_detail:
            # 获取说话人标�?(使用 SpeakerId 字段)
            speaker_id = segment.get('SpeakerId', segment.get('SpeakerTag', 0))
            speaker = chr(65 + speaker_id)  # 0 -> A, 1 -> B, etc.

            # 获取文本
            text = segment.get('FinalSentence', '')

            # 获取时间戳（毫秒转秒�?            start_time = segment.get('StartMs', segment.get('StartTime', 0)) / 1000
            end_time = segment.get('EndMs', segment.get('EndTime', 0)) / 1000

            # 检测是否有�?            harmful = is_harmful(text)

            utterances.append({
                "start": start_time,
                "end": end_time,
                "speaker": speaker,
                "text": text,
                "harmful_flag": harmful
            })

        logger.info(f"Parsed {len(utterances)} utterances from ASR result")
        return utterances

    def process(self, audio_url: str) -> List[Dict[str, Any]]:
        """
        处理音频文件（完整流程）

        Args:
            audio_url: 音频文件 URL（需要可公开访问�?
        Returns:
            utterance 列表
        """
        # 创建任务
        task_id = self.create_recognition_task(audio_url)

        # 等待完成
        result = self.wait_for_completion(task_id)

        # 解析结果
        utterances = self.parse_result(result)

        return utterances
