import pytest

from src.models import EvidenceChunk, PaperDocument
from src.retrieval import ResearchRAG, RetrievedEvidence
from src.storage import CorpusStorage


@pytest.mark.parametrize(
    ("quotes", "expected"),
    [
        (
            [
                "关键词：口碑；结果显示；样本量有限",
                "本研究采用问卷调查收集购买意愿数据，结果显示负面口碑显著降低购买意愿；"
                "本研究的局限是样本只来自一个城市。",
            ],
            (
                "本研究采用问卷调查收集购买意愿数据",
                "结果显示负面口碑显著降低购买意愿",
                "本研究的局限是样本只来自一个城市。",
            ),
        ),
        (
            [
                "We surveyed 300 drivers. The results show lower purchase intentions after negative reviews.",
                "A limitation is that all respondents lived in one city.",
            ],
            (
                "We surveyed 300 drivers.",
                "The results show lower purchase intentions after negative reviews.",
                "A limitation is that all respondents lived in one city.",
            ),
        ),
        (
            [
                "新能源汽车口碑可能影响购买意愿。本研究选取新浪微博作为网络平台样本。"
                "续航不足是消费者关注的问题。未来研究可以讨论政策变化。"
            ],
            ("本研究选取新浪微博作为网络平台样本。", "", ""),
        ),
        (
            ["方法：双重差分。结果：购车意愿下降。局限性：样本只来自一个城市。"],
            ("方法：双重差分。", "结果：购车意愿下降。", "局限性：样本只来自一个城市。"),
        ),
        (
            ["本文采用问卷调查法，但样本量较小。"],
            ("本文采用问卷调查法", "", "但样本量较小。"),
        ),
        (
            [
                "120\n中国管理科学\n关键词：采用回归模型；研究发现；样本量有限\n"
                "# 研究方法\n表4 消费者投诉数据集主题结果：发动机动力不足。"
            ],
            ("", "", ""),
        ),
    ],
    ids=[
        "chinese-clauses", "english", "methods-only", "explicit-labels",
        "methods-and-limitations", "metadata-and-background",
    ],
)
def test_screen_extracts_only_field_specific_cited_text(tmp_path, monkeypatch, quotes, expected):
    storage = CorpusStorage(str(tmp_path / "corpus.sqlite3"))
    document = PaperDocument(
        document_id="doc", source_path="paper.md", filename="paper.md",
        file_type="md", title="Study", sha256="hash", parser="plain",
    )
    storage.save_document(document)
    matches = [
        RetrievedEvidence(
            chunk=EvidenceChunk(
                chunk_id=str(index), document_id=document.document_id, element_ids=[],
                text=quote, search_text=quote,
            ),
            score=1 - index * 0.1,
        )
        for index, quote in enumerate(quotes)
    ]
    rag = ResearchRAG(storage)
    monkeypatch.setattr(rag, "retrieve", lambda *args, **kwargs: matches)

    item, = rag.screen("新能源汽车负面口碑与购买意愿").items

    assert (item.methods_data, item.main_findings, item.limitations) == expected
    assert [citation.quote for citation in item.citations] == quotes
    assert all(not excerpt or any(excerpt in quote for quote in quotes) for excerpt in expected)
