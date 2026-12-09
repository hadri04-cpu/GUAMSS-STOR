-- GUAMSS e-STOR : skema pangkalan data awal
-- Semua kuantiti dalam NUMERIC(14,3), nilai wang dalam NUMERIC(16,4) (dipaparkan 2 t.p.)

CREATE TABLE roles (
  id          SERIAL PRIMARY KEY,
  code        VARCHAR(30) UNIQUE NOT NULL,      -- ADMIN, PENYELARAS, PENGGUNA
  name        VARCHAR(100) NOT NULL,
  description TEXT
);

CREATE TABLE departments (
  id         SERIAL PRIMARY KEY,
  name       VARCHAR(150) UNIQUE NOT NULL,
  is_active  BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at TIMESTAMPTZ
);

CREATE TABLE users (
  id              SERIAL PRIMARY KEY,
  username        VARCHAR(60) UNIQUE NOT NULL,
  password_hash   VARCHAR(200) NOT NULL,
  full_name       VARCHAR(150) NOT NULL,
  position        VARCHAR(150),            -- jawatan
  staff_category  VARCHAR(20),             -- GURU / AKP / LAIN
  email           VARCHAR(150),
  phone           VARCHAR(30),
  role_id         INT NOT NULL REFERENCES roles(id),
  department_id   INT REFERENCES departments(id),
  is_active       BOOLEAN NOT NULL DEFAULT TRUE,
  must_change_password BOOLEAN NOT NULL DEFAULT FALSE,
  failed_logins   INT NOT NULL DEFAULT 0,
  locked_until    TIMESTAMPTZ,
  last_login_at   TIMESTAMPTZ,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at      TIMESTAMPTZ
);
CREATE INDEX idx_users_role ON users(role_id);

CREATE TABLE sessions (
  id          VARCHAR(128) PRIMARY KEY,     -- hash SHA-256 token sesi
  user_id     INT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_seen   TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at  TIMESTAMPTZ NOT NULL,
  ip          VARCHAR(64),
  user_agent  TEXT
);
CREATE INDEX idx_sessions_user ON sessions(user_id);

-- Tetapan maklumat stor (satu baris)
CREATE TABLE store_settings (
  id                      INT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  ministry_name           VARCHAR(200),
  department_name         VARCHAR(200),
  school_address          TEXT,
  store_category          VARCHAR(150),
  usage_year              INT,
  previous_year_balance   NUMERIC(16,4),          -- nilai baki tahun sebelum (rujukan maklumat)
  store_officer_name      VARCHAR(150),
  store_officer_position  VARCHAR(150),
  technical_officer_name  VARCHAR(150),
  technical_officer_position VARCHAR(150),
  approver_name           VARCHAR(150),
  approver_position       VARCHAR(150),
  receiver_name           VARCHAR(150),
  receiver_position       VARCHAR(150),
  valuation_method        VARCHAR(20) NOT NULL DEFAULT 'PURATA',   -- PURATA (purata wajaran) | FIFO
  logo_path               VARCHAR(300),
  allow_partial_issue     BOOLEAN NOT NULL DEFAULT TRUE,
  session_hours           INT NOT NULL DEFAULT 8,
  updated_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_by              INT REFERENCES users(id)
);

-- Senarai rujukan boleh dikonfigurasi: UNIT, JENIS_TERIMAAN, JENIS_PERGERAKAN, KUMPULAN_STOK
CREATE TABLE lookups (
  id         SERIAL PRIMARY KEY,
  type       VARCHAR(40) NOT NULL,
  code       VARCHAR(60) NOT NULL,
  label      VARCHAR(150) NOT NULL,
  sort_order INT NOT NULL DEFAULT 0,
  is_active  BOOLEAN NOT NULL DEFAULT TRUE,
  UNIQUE(type, code)
);

CREATE TABLE financial_periods (
  id           SERIAL PRIMARY KEY,
  year         INT UNIQUE NOT NULL,
  start_date   DATE NOT NULL,
  end_date     DATE NOT NULL,
  status       VARCHAR(20) NOT NULL DEFAULT 'BUKA',   -- BUKA | DITUTUP
  closed_at    TIMESTAMPTZ,
  closed_by    INT REFERENCES users(id),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE stock_categories (
  id          SERIAL PRIMARY KEY,
  code        VARCHAR(30) UNIQUE NOT NULL,
  name        VARCHAR(150) NOT NULL,
  description TEXT,
  is_active   BOOLEAN NOT NULL DEFAULT TRUE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at  TIMESTAMPTZ
);

CREATE TABLE stock_locations (
  id          SERIAL PRIMARY KEY,
  name        VARCHAR(150) NOT NULL,          -- lokasi penyimpanan
  warehouse   VARCHAR(100),                   -- gudang/seksyen
  is_active   BOOLEAN NOT NULL DEFAULT TRUE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at  TIMESTAMPTZ,
  UNIQUE(name, warehouse)
);

CREATE TABLE suppliers (
  id          SERIAL PRIMARY KEY,
  name        VARCHAR(200) NOT NULL,
  reg_no      VARCHAR(60),
  address     TEXT,
  phone       VARCHAR(40),
  email       VARCHAR(150),
  is_active   BOOLEAN NOT NULL DEFAULT TRUE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at  TIMESTAMPTZ
);

CREATE TABLE stock_items (
  id                SERIAL PRIMARY KEY,
  reg_no            VARCHAR(30) UNIQUE NOT NULL,     -- no. pendaftaran automatik
  name              VARCHAR(200) NOT NULL,
  description       TEXT,
  card_no           VARCHAR(60),                     -- no. kad stok
  stock_code        VARCHAR(60) UNIQUE NOT NULL,     -- no. kod stok
  stock_group       VARCHAR(60),                     -- kumpulan stok (lookups KUMPULAN_STOK)
  category_id       INT NOT NULL REFERENCES stock_categories(id),
  unit              VARCHAR(60) NOT NULL,            -- unit pengukuran (lookups UNIT)
  movement_type     VARCHAR(60),                     -- jenis pergerakan (lookups JENIS_PERGERAKAN)
  location_id       INT REFERENCES stock_locations(id),
  warehouse         VARCHAR(100),
  row_no            VARCHAR(20),
  rack_no           VARCHAR(20),
  level_no          VARCHAR(20),
  bin_no            VARCHAR(20),
  max_level         NUMERIC(14,3) NOT NULL DEFAULT 0,
  reorder_level     NUMERIC(14,3) NOT NULL DEFAULT 0,   -- paras menokok
  min_level         NUMERIC(14,3) NOT NULL DEFAULT 0,
  opening_qty       NUMERIC(14,3) NOT NULL DEFAULT 0,
  opening_value     NUMERIC(16,4) NOT NULL DEFAULT 0,
  valuation_method  VARCHAR(20),                     -- NULL = ikut tetapan stor
  current_qty       NUMERIC(14,3) NOT NULL DEFAULT 0 CHECK (current_qty >= 0),
  current_value     NUMERIC(16,4) NOT NULL DEFAULT 0 CHECK (current_value >= 0),
  is_requestable    BOOLEAN NOT NULL DEFAULT TRUE,   -- dipaparkan dalam katalog permohonan
  status            VARCHAR(20) NOT NULL DEFAULT 'AKTIF',  -- AKTIF | TIDAK_AKTIF
  version           INT NOT NULL DEFAULT 1,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  created_by        INT REFERENCES users(id),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  deleted_at        TIMESTAMPTZ,
  CHECK (min_level >= 0 AND reorder_level >= 0 AND max_level >= 0)
);
CREATE INDEX idx_items_category ON stock_items(category_id);
CREATE INDEX idx_items_location ON stock_items(location_id);
CREATE INDEX idx_items_name ON stock_items(lower(name));

-- Baki awal bagi setiap tahun kewangan (bawa hadapan)
CREATE TABLE stock_opening_balances (
  id          SERIAL PRIMARY KEY,
  item_id     INT NOT NULL REFERENCES stock_items(id),
  year        INT NOT NULL,
  qty         NUMERIC(14,3) NOT NULL DEFAULT 0,
  value       NUMERIC(16,4) NOT NULL DEFAULT 0,
  source      VARCHAR(20) NOT NULL DEFAULT 'DAFTAR',  -- DAFTAR | BAWA_HADAPAN | MANUAL
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE(item_id, year)
);

-- Lot kos untuk kaedah FIFO (juga merekod setiap kemasukan stok)
CREATE TABLE stock_lots (
  id            SERIAL PRIMARY KEY,
  item_id       INT NOT NULL REFERENCES stock_items(id),
  source_type   VARCHAR(20) NOT NULL,      -- BAKI_AWAL | TERIMAAN | PELARASAN | PEMBATALAN
  source_id     INT,
  received_date DATE NOT NULL,
  qty_in        NUMERIC(14,3) NOT NULL CHECK (qty_in > 0),
  qty_remaining NUMERIC(14,3) NOT NULL CHECK (qty_remaining >= 0),
  unit_cost     NUMERIC(16,4) NOT NULL CHECK (unit_cost >= 0),
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_lots_item ON stock_lots(item_id, received_date, id);

CREATE TABLE stock_receipts (
  id                SERIAL PRIMARY KEY,
  receipt_no        VARCHAR(30) UNIQUE NOT NULL,
  receipt_date      DATE NOT NULL,
  order_no          VARCHAR(80),           -- no. nota pesanan
  order_date        DATE,
  delivery_no       VARCHAR(80),           -- no. nota hantaran
  receipt_type      VARCHAR(60),           -- lookups JENIS_TERIMAAN
  transport_info    TEXT,
  supplier_id       INT REFERENCES suppliers(id),
  store_officer_id  INT REFERENCES users(id),
  notes             TEXT,
  status            VARCHAR(20) NOT NULL DEFAULT 'DISAHKAN', -- DRAF | DISAHKAN | DIBATALKAN
  total_value       NUMERIC(16,4) NOT NULL DEFAULT 0,
  idempotency_key   VARCHAR(80) UNIQUE,
  created_by        INT NOT NULL REFERENCES users(id),
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  confirmed_at      TIMESTAMPTZ,
  confirmed_by      INT REFERENCES users(id),
  cancelled_at      TIMESTAMPTZ,
  cancelled_by      INT REFERENCES users(id),
  cancel_reason     TEXT
);
CREATE INDEX idx_receipts_date ON stock_receipts(receipt_date);

CREATE TABLE stock_receipt_items (
  id          SERIAL PRIMARY KEY,
  receipt_id  INT NOT NULL REFERENCES stock_receipts(id),
  item_id     INT NOT NULL REFERENCES stock_items(id),
  qty         NUMERIC(14,3) NOT NULL CHECK (qty > 0),
  unit_price  NUMERIC(16,4) NOT NULL CHECK (unit_price >= 0),
  total_price NUMERIC(16,4) NOT NULL,
  notes       TEXT
);
CREATE INDEX idx_receipt_items_item ON stock_receipt_items(item_id);

CREATE TABLE stock_requests (
  id              SERIAL PRIMARY KEY,
  request_no      VARCHAR(30) UNIQUE,      -- dijana semasa dihantar
  requester_id    INT NOT NULL REFERENCES users(id),
  requester_name  VARCHAR(150) NOT NULL,
  requester_position VARCHAR(150),
  department_id   INT REFERENCES departments(id),
  department_name VARCHAR(150),
  request_date    DATE NOT NULL DEFAULT CURRENT_DATE,
  purpose         TEXT,
  notes           TEXT,
  status          VARCHAR(30) NOT NULL DEFAULT 'DRAF',
  submitted_at    TIMESTAMPTZ,
  reviewed_by     INT REFERENCES users(id),
  reviewed_at     TIMESTAMPTZ,
  decision_notes  TEXT,
  received_confirmed_at TIMESTAMPTZ,
  version         INT NOT NULL DEFAULT 1,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (status IN ('DRAF','DIHANTAR','DALAM_SEMAKAN','DILULUSKAN','DILULUSKAN_SEBAHAGIAN','DITOLAK',
                    'MENUNGGU_PENGELUARAN','DIKELUARKAN','SELESAI','DIBATALKAN'))
);
CREATE INDEX idx_requests_requester ON stock_requests(requester_id);
CREATE INDEX idx_requests_status ON stock_requests(status);

CREATE TABLE stock_request_items (
  id            SERIAL PRIMARY KEY,
  request_id    INT NOT NULL REFERENCES stock_requests(id) ON DELETE CASCADE,
  item_id       INT NOT NULL REFERENCES stock_items(id),
  qty_requested NUMERIC(14,3) NOT NULL CHECK (qty_requested > 0),
  qty_approved  NUMERIC(14,3) CHECK (qty_approved >= 0),
  qty_issued    NUMERIC(14,3) NOT NULL DEFAULT 0,
  qty_received  NUMERIC(14,3),
  purpose       TEXT,
  notes         TEXT,
  UNIQUE(request_id, item_id)
);

CREATE TABLE stock_approvals (
  id           SERIAL PRIMARY KEY,
  request_id   INT NOT NULL REFERENCES stock_requests(id),
  approver_id  INT NOT NULL REFERENCES users(id),
  action       VARCHAR(30) NOT NULL,   -- SEMAK | LULUS | LULUS_SEBAHAGIAN | TOLAK | BATAL
  notes        TEXT,
  snapshot     JSONB,                  -- kuantiti diluluskan setiap item
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_approvals_request ON stock_approvals(request_id);

CREATE TABLE stock_issues (
  id                SERIAL PRIMARY KEY,
  issue_no          VARCHAR(30) UNIQUE NOT NULL,
  issue_date        DATE NOT NULL,
  request_id        INT REFERENCES stock_requests(id),
  bpsi_no           VARCHAR(60),
  recipient_name    VARCHAR(150),
  requester_name    VARCHAR(150),
  requester_position VARCHAR(150),
  department_name   VARCHAR(150),
  store_officer_id  INT REFERENCES users(id),
  notes             TEXT,
  status            VARCHAR(20) NOT NULL DEFAULT 'DISAHKAN', -- DRAF | DISAHKAN | DIBATALKAN
  total_value       NUMERIC(16,4) NOT NULL DEFAULT 0,
  idempotency_key   VARCHAR(80) UNIQUE,
  received_confirmed_at TIMESTAMPTZ,
  received_confirmed_by INT REFERENCES users(id),
  created_by        INT NOT NULL REFERENCES users(id),
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  confirmed_at      TIMESTAMPTZ,
  confirmed_by      INT REFERENCES users(id),
  cancelled_at      TIMESTAMPTZ,
  cancelled_by      INT REFERENCES users(id),
  cancel_reason     TEXT
);
CREATE INDEX idx_issues_date ON stock_issues(issue_date);
CREATE INDEX idx_issues_request ON stock_issues(request_id);

CREATE TABLE stock_issue_items (
  id               SERIAL PRIMARY KEY,
  issue_id         INT NOT NULL REFERENCES stock_issues(id),
  item_id          INT NOT NULL REFERENCES stock_items(id),
  request_item_id  INT REFERENCES stock_request_items(id),
  qty              NUMERIC(14,3) NOT NULL CHECK (qty > 0),
  unit_cost        NUMERIC(16,4) NOT NULL DEFAULT 0,
  total_cost       NUMERIC(16,4) NOT NULL DEFAULT 0,
  notes            TEXT
);
CREATE INDEX idx_issue_items_item ON stock_issue_items(item_id);

CREATE TABLE stock_adjustments (
  id              SERIAL PRIMARY KEY,
  adjustment_no   VARCHAR(30) UNIQUE NOT NULL,
  adjustment_date DATE NOT NULL,
  adj_type        VARCHAR(20) NOT NULL,   -- TAMBAH | KURANG | PEMBATALAN_TERIMAAN | PEMBATALAN_KELUARAN
  item_id         INT REFERENCES stock_items(id),
  qty             NUMERIC(14,3),
  unit_cost       NUMERIC(16,4),
  ref_type        VARCHAR(20),            -- TERIMAAN | KELUARAN
  ref_id          INT,
  reason          TEXT NOT NULL,
  idempotency_key VARCHAR(80) UNIQUE,
  created_by      INT NOT NULL REFERENCES users(id),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Lejar pergerakan stok: SETIAP perubahan baki direkod di sini (sumber kad stok KEW.PS-3)
CREATE TABLE stock_transactions (
  id             BIGSERIAL PRIMARY KEY,
  item_id        INT NOT NULL REFERENCES stock_items(id),
  txn_date       DATE NOT NULL,
  txn_type       VARCHAR(20) NOT NULL,   -- BAKI_AWAL | TERIMAAN | KELUARAN | PELARASAN_TAMBAH | PELARASAN_KURANG | BATAL_TERIMAAN | BATAL_KELUARAN
  direction      SMALLINT NOT NULL CHECK (direction IN (1,-1)),
  qty            NUMERIC(14,3) NOT NULL CHECK (qty > 0),
  unit_cost      NUMERIC(16,4) NOT NULL DEFAULT 0,
  total_value    NUMERIC(16,4) NOT NULL DEFAULT 0,
  balance_qty    NUMERIC(14,3) NOT NULL CHECK (balance_qty >= 0),
  balance_value  NUMERIC(16,4) NOT NULL CHECK (balance_value >= 0),
  ref_type       VARCHAR(20),            -- TERIMAAN | KELUARAN | PELARASAN | DAFTAR
  ref_id         INT,
  ref_no         VARCHAR(40),
  party          VARCHAR(200),           -- pembekal / penerima
  notes          TEXT,
  created_by     INT REFERENCES users(id),
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_txn_item_date ON stock_transactions(item_id, txn_date, id);
CREATE INDEX idx_txn_date ON stock_transactions(txn_date);
CREATE INDEX idx_txn_ref ON stock_transactions(ref_type, ref_id);

CREATE TABLE stock_documents (
  id           SERIAL PRIMARY KEY,
  doc_type     VARCHAR(30) NOT NULL,    -- LAMPIRAN | KEW.PS-1 | KEW.PS-3 | ...
  ref_type     VARCHAR(20),
  ref_id       INT,
  ref_no       VARCHAR(60),
  file_name    VARCHAR(255),
  stored_name  VARCHAR(255),
  mime_type    VARCHAR(120),
  size_bytes   INT,
  params       JSONB,
  generated_by INT REFERENCES users(id),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_docs_ref ON stock_documents(ref_type, ref_id);

CREATE TABLE notifications (
  id          BIGSERIAL PRIMARY KEY,
  user_id     INT NOT NULL REFERENCES users(id),
  type        VARCHAR(40) NOT NULL,
  title       VARCHAR(200) NOT NULL,
  message     TEXT,
  link        VARCHAR(200),
  dedupe_key  VARCHAR(120),
  is_read     BOOLEAN NOT NULL DEFAULT FALSE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_notif_user ON notifications(user_id, is_read, created_at DESC);

CREATE TABLE audit_logs (
  id          BIGSERIAL PRIMARY KEY,
  user_id     INT REFERENCES users(id),
  username    VARCHAR(60),
  action      VARCHAR(60) NOT NULL,
  entity      VARCHAR(40),
  entity_id   VARCHAR(40),
  ref_no      VARCHAR(60),
  before_data JSONB,
  after_data  JSONB,
  ip          VARCHAR(64),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_audit_created ON audit_logs(created_at DESC);
CREATE INDEX idx_audit_entity ON audit_logs(entity, entity_id);

-- Penjana nombor rujukan berjujukan (dikunci semasa transaksi)
CREATE TABLE document_sequences (
  prefix   VARCHAR(20) NOT NULL,
  year     INT NOT NULL,
  last_no  INT NOT NULL DEFAULT 0,
  PRIMARY KEY(prefix, year)
);

-- Rekod sandaran
CREATE TABLE backups (
  id         SERIAL PRIMARY KEY,
  file_name  VARCHAR(255) NOT NULL,
  size_bytes BIGINT,
  created_by INT REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  notes      TEXT
);

-- Audit log tidak boleh diubah atau dipadam
CREATE OR REPLACE FUNCTION forbid_change() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'Rekod % tidak boleh diubah atau dipadam', TG_TABLE_NAME;
END; $$ LANGUAGE plpgsql;

CREATE TRIGGER trg_audit_immutable BEFORE UPDATE OR DELETE ON audit_logs
  FOR EACH ROW EXECUTE FUNCTION forbid_change();
CREATE TRIGGER trg_txn_immutable BEFORE UPDATE OR DELETE ON stock_transactions
  FOR EACH ROW EXECUTE FUNCTION forbid_change();
