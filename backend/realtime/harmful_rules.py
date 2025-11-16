"""
Harmful language detection rules.
This module checks for harmful keywords in text.
"""

HARMFUL_KEYWORDS = [
    "没用", "废物", "滚出去", "闭嘴",
    "讨厌你", "后悔生你", "打死你",
    "蠢", "笨蛋", "白痴", "傻子",
    "去死", "滚", "混蛋"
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
