"""Train and evaluate the synthetic ticket classifier without external services."""
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.pipeline import Pipeline
from sklearn.model_selection import cross_val_predict, StratifiedKFold
from sklearn.metrics import accuracy_score, precision_recall_fscore_support, confusion_matrix
from main import TRAIN_TEXT, TRAIN_LABELS, CATEGORIES

model = Pipeline([
    ("tfidf", TfidfVectorizer(ngram_range=(1, 2), stop_words="english")),
    ("logistic", LogisticRegression(max_iter=1000, random_state=42))
])

cv = StratifiedKFold(n_splits=2, shuffle=True, random_state=42)
predictions = cross_val_predict(model, TRAIN_TEXT, TRAIN_LABELS, cv=cv)
precision, recall, f1, _ = precision_recall_fscore_support(TRAIN_LABELS, predictions, average="weighted", zero_division=0)
model.fit(TRAIN_TEXT, TRAIN_LABELS)

print({
    "dataset": "synthetic demonstration data",
    "accuracy": accuracy_score(TRAIN_LABELS, predictions),
    "precision": precision,
    "recall": recall,
    "f1": f1,
    "confusion_matrix": confusion_matrix(TRAIN_LABELS, predictions, labels=CATEGORIES).tolist()
})
