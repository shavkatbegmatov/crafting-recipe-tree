-- Foydalanuvchining o'yin kontraktlari (masalan, "MAREX — Tormoznaya sektsiya").
--
-- O'yinda kontraktlar har bir o'yinchida har xil bo'ladi, shuning uchun ular SHAXSIY:
-- har foydalanuvchi o'z kontraktlarini saqlaydi. Itemlar versiyaga bog'langani uchun
-- kontrakt ham bitta o'yin versiyasiga tegishli (inventar kabi).
--
-- Talab miqdorlari kasr bo'lishi mumkin (masalan, Voda 27.08 kg), shuning uchun NUMERIC.
-- delivered_quantity — o'yinda allaqachon topshirilgan miqdor (progress).

CREATE TABLE user_contracts (
    id              BIGSERIAL     PRIMARY KEY,
    user_id         BIGINT        NOT NULL REFERENCES users(id)         ON DELETE CASCADE,
    game_version_id BIGINT        NOT NULL REFERENCES game_versions(id) ON DELETE CASCADE,
    corporation     VARCHAR(100),
    title           VARCHAR(200)  NOT NULL,
    project         VARCHAR(200),
    reference_code  VARCHAR(50),
    reward          NUMERIC(14,2) CHECK (reward IS NULL OR reward >= 0),
    -- Mutlaq vaqt (UTC): foydalanuvchi turli vaqt zonasidagi qurilmadan kirsa ham to'g'ri.
    deadline        TIMESTAMPTZ,
    notes           VARCHAR(500),
    created_at      TIMESTAMP     NOT NULL DEFAULT NOW(),
    updated_at      TIMESTAMP     NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_user_contracts_user_version ON user_contracts (user_id, game_version_id);

CREATE TABLE user_contract_requirements (
    id                 BIGSERIAL     PRIMARY KEY,
    contract_id        BIGINT        NOT NULL REFERENCES user_contracts(id) ON DELETE CASCADE,
    -- Item o'chirilsa, talab ham o'chadi (inventar va sevimlilar kabi).
    craft_item_id      BIGINT        NOT NULL REFERENCES craft_items(id)    ON DELETE CASCADE,
    required_quantity  NUMERIC(14,4) NOT NULL CHECK (required_quantity > 0),
    delivered_quantity NUMERIC(14,4) NOT NULL DEFAULT 0 CHECK (delivered_quantity >= 0),
    sort_order         INTEGER       NOT NULL DEFAULT 0,
    CONSTRAINT uq_contract_requirement_item UNIQUE (contract_id, craft_item_id),
    CONSTRAINT chk_contract_delivered_le_required CHECK (delivered_quantity <= required_quantity)
);

CREATE INDEX idx_contract_requirements_contract ON user_contract_requirements (contract_id, sort_order);
