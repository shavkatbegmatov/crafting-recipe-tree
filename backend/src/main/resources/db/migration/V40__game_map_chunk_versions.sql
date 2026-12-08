-- Xarita tarixi: chunk'ning har o'zgargan holati. game_map_chunks — faqat oxirgi holat, bu yerda
-- vaqt bo'yicha versiyalar: xaritani istalgan paytdagidek ko'rsatish uchun ("vaqt mashinasi").
-- Eski versiyalar siyraklashtiriladi (GameMapService.thinHistory): 2 kundan eskisi — chunk uchun
-- soatiga bitta, 30 kundan eskisi — faqat o'sha paytdagi holat.
CREATE TABLE game_map_chunk_versions (
    cx          INTEGER     NOT NULL,
    cy          INTEGER     NOT NULL,
    captured_at TIMESTAMPTZ NOT NULL,
    terrain     BYTEA       NOT NULL,
    visible     BYTEA       NOT NULL,
    dominant    SMALLINT    NOT NULL,
    explored    SMALLINT    NOT NULL,
    rocks       INTEGER     NOT NULL,
    uploaded_by BIGINT      REFERENCES users (id) ON DELETE SET NULL,
    PRIMARY KEY (cx, cy, captured_at)
);

CREATE INDEX idx_game_map_chunk_versions_time ON game_map_chunk_versions (captured_at);

-- Tarix shu yerdan boshlanadi: har chunk'ning hozirgi holati — uning birinchi versiyasi.
INSERT INTO game_map_chunk_versions (cx, cy, captured_at, terrain, visible, dominant, explored, rocks, uploaded_by)
SELECT cx, cy, captured_at, terrain, visible, dominant, explored, rocks, uploaded_by
  FROM game_map_chunks;
