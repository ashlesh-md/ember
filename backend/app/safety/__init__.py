"""Safety layer: classify messages, decide what to do, and build the safety prompt.

Stage one is a fast local rule classifier (always on, no network). A model
classifier can be added behind the same `Classifier` protocol later; the
policy in `policy.py` does not change.
"""

from .classifier import Level, RuleClassifier, Verdict
from .helplines import Helpline, helplines_for
from .policy import Action, Decision, decide
from .prompt import safety_block

__all__ = [
    "Action",
    "Decision",
    "Helpline",
    "Level",
    "RuleClassifier",
    "Verdict",
    "decide",
    "helplines_for",
    "safety_block",
]
