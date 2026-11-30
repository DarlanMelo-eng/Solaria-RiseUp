-- Lote 18: foto de perfil. Só ACRESCENTA uma tabela; nenhuma tabela existente muda.
-- Aplicar fora do banco de testes apenas com backup (trava do drizzle.config.ts).
CREATE TABLE "fotos_perfil" (
	"usuario_id" uuid PRIMARY KEY NOT NULL,
	"mime" varchar(12) NOT NULL,
	"largura" integer NOT NULL,
	"altura" integer NOT NULL,
	"sha256" char(64) NOT NULL,
	"dados" "bytea" NOT NULL,
	"atualizado_em" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "fotos_perfil_mime_check" CHECK ("fotos_perfil"."mime" IN ('image/webp', 'image/jpeg', 'image/png')),
	CONSTRAINT "fotos_perfil_dimensoes_check" CHECK ("fotos_perfil"."largura" BETWEEN 64 AND 1024 AND "fotos_perfil"."altura" BETWEEN 64 AND 1024),
	CONSTRAINT "fotos_perfil_sha256_check" CHECK ("fotos_perfil"."sha256" ~ '^[0-9a-f]{64}$'),
	CONSTRAINT "fotos_perfil_tamanho_check" CHECK (octet_length("fotos_perfil"."dados") BETWEEN 1 AND 307200)
);
--> statement-breakpoint
ALTER TABLE "fotos_perfil" ADD CONSTRAINT "fotos_perfil_usuario_id_fkey" FOREIGN KEY ("usuario_id") REFERENCES "public"."usuarios"("id") ON DELETE cascade ON UPDATE no action;