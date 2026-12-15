CREATE TABLE user_market_deals (
    id         BIGSERIAL PRIMARY KEY,
    user_id    BIGINT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    order_id   VARCHAR(64),
    base_id    VARCHAR(64),
    base_name  VARCHAR(128),
    item_code  VARCHAR(64) NOT NULL,
    side       VARCHAR(8) NOT NULL,
    qty        DOUBLE PRECISION NOT NULL,
    price      DOUBLE PRECISION NOT NULL,
    total      DOUBLE PRECISION NOT NULL,
    cashback   DOUBLE PRECISION NOT NULL DEFAULT 0,
    balance    DOUBLE PRECISION,
    exact      BOOLEAN NOT NULL DEFAULT TRUE,
    manual     BOOLEAN NOT NULL DEFAULT FALSE,
    note       VARCHAR(255),
    dealt_at   TIMESTAMP NOT NULL,
    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX idx_user_market_deals_user_time ON user_market_deals (user_id, dealt_at DESC, id DESC);
CREATE INDEX idx_user_market_deals_user_side ON user_market_deals (user_id, side, dealt_at DESC);
