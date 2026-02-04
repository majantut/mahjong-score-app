CREATE TABLE players (
    Id UUID PRIMARY KEY;
    Name VARCHAR(255) NOT NULL DEFAULT '',
    Deposition INT DEFAULT 0,
    Deleted BOOLEAN DEFAULT false,
    UserId UUID
);