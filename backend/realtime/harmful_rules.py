"""
Harmful language detection rules.
This module checks for harmful keywords in text.
"""

HARMFUL_KEYWORDS = [
    # 侮辱性词汇
    "没用", "废物", "蠢", "笨蛋", "白痴", "傻子", "混蛋", "垃圾", "窝囊废",
    "丢人", "丢脸", "羞耻", "丢死人", "没出息",

    # 脏话粗口
    "操你妈", "他妈的", "妈的", "去你妈的", "你妈", "草你妈", "日你妈",
    "操", "草", "日", "shit", "fuck", "damn",

    # 威胁性语言
    "滚出去", "闭嘴", "打死你", "去死", "滚", "揍你", "杀了你",
    "不要你了", "丢掉你", "不认你", "流浪去", "扔出去",

    # 情感伤害
    "讨厌你", "后悔生你", "不爱你", "恨你", "烦死了",
    "看见你就烦", "懒得理你", "不配", "别烦我",

    # 否定贬低
    "就知道", "永远不会", "从来没有", "一点用都没有",
    "什么都不会", "什么都做不好", "这么简单都不会",
]


def is_harmful(text: str) -> bool:
    """
    Check if text contains harmful keywords

    Args:
        text: Text to check

    Returns:
        True if text contains any harmful keyword
    """
    text_lower = text.lower()
    return any(keyword in text_lower for keyword in HARMFUL_KEYWORDS)


def get_harmful_keywords(text: str) -> list[str]:
    """
    Get list of harmful keywords found in text

    Args:
        text: Text to check

    Returns:
        List of harmful keywords found
    """
    text_lower = text.lower()
    return [keyword for keyword in HARMFUL_KEYWORDS if keyword in text_lower]


async def is_harmful_advanced(text: str, use_llm: bool = True) -> tuple[bool, dict]:
    """
    高级有害语检测（关键词 + LLM）

    Args:
        text: 要检测的文本
        use_llm: 是否使用 LLM 检测（关键词未命中时）

    Returns:
        (is_harmful, details) tuple
        - is_harmful: 是否有害
        - details: {
            "method": "keyword" | "llm",
            "keywords": [...],  # 如果是关键词检测
            "severity": int,    # 如果是 LLM 检测
            "category": str,    # 如果是 LLM 检测
            "explanation": str  # 如果是 LLM 检测
          }
    """
    # 1. 先用关键词快速检测
    keywords = get_harmful_keywords(text)
    if keywords:
        return True, {
            "method": "keyword",
            "keywords": keywords,
            "severity": 3,  # 关键词命中默认中等严重度
            "category": "关键词匹配",
            "explanation": f"包含有害关键词: {', '.join(keywords)}"
        }

    # 2. 关键词未命中，使用 LLM 深度分析
    if use_llm:
        try:
            from realtime.llm_harmful_detector import LLMHarmfulDetector
            detector = LLMHarmfulDetector()
            analysis = await detector.detect(text)

            # 只有 LLM 判定为有害且严重度 >= 3 时才认为有害
            # 这样可以避免过度敏感（如"你真聪明"被误判）
            severity = analysis.get("severity", 0)
            is_harmful_llm = analysis["is_harmful"] and severity >= 3

            return is_harmful_llm, {
                "method": "llm",
                "severity": severity,
                "category": analysis.get("category", "unknown"),
                "explanation": analysis.get("explanation", "")
            }
        except Exception as e:
            import logging
            logger = logging.getLogger(__name__)
            logger.error(f"LLM detection failed: {e}")
            # LLM 失败，保守返回 False
            return False, {
                "method": "llm",
                "error": str(e)
            }

    # 3. 不使用 LLM 且关键词未命中
    return False, {"method": "none"}
