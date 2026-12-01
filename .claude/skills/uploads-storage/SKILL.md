---
name: uploads-storage
description: Padrão UNIVERSAL de uploads e storage para QUALQUER projeto/linguagem (Python, Rust, Go) e QUALQUER storage (filesystem local NVMe, BackBlaze B2, AWS S3, Azure Blob, GCS) — wrapper save_upload, duas tabelas org_uploads/user_uploads, filename {slug}-{uuid4}, modes raw/image/document, image→AVIF, FK single-instance vs join table, visibility public/tenant/private + ACL, abstração StorageBackend, serving UUID-público vs auth-gated. INVOCAR SEMPRE antes de escrever qualquer código de upload (arquivo/imagem/documento/mídia/áudio/vídeo/export), criar nova `kind`, modelar entidade com upload, ou planejar migração local → object storage. Complementa skill `image-processing` (OpenCV/AVIF puro).
---

# Uploads & Storage — Padrão Universal

**Este é o contrato único de uploads para todos os projetos, em qualquer linguagem e qualquer storage.** Não re-derive nada: siga o contrato universal (§0), use o eixo de storage (§Storage) como costura, e copie a implementação de referência em Python (§1–§10) ou o contrato idiomático em Rust (§Rust) / Go (§Go).

Wrapper canônico `save_upload` + duas tabelas `org_uploads` / `user_uploads` resolvem 100% dos casos. Toda rota/handler que aceita um arquivo deve: validar → `save_upload` → criar row na tabela correta → referenciar via FK/join na entidade dona. **Escolha da tabela:** arquivo da organização → `org_uploads` (`organization_id NOT NULL`); arquivo do usuário antes/fora de qualquer org → `user_uploads` (`owner_user_id NOT NULL`). Cada projeto cria só a(s) tabela(s) que usa (projeto org-owned→`org_uploads`; user-owned→`user_uploads`; misto→ambas). Invariantes normativos vivem na rule **`uploads.md`**.

## 0. Contrato universal (language- & storage-agnostic)

O que NÃO muda entre linguagens nem entre backends de storage:

| Invariante           | Regra                                                                                                  |
| -------------------- | ------------------------------------------------------------------------------------------------------ |
| **Wrapper único**    | `save_upload(file, *path_parts, mode, ...)` — boundary única de IO. Nunca gravar bytes/URL na mão.     |
| **Duas tabelas**     | `org_uploads` (`organization_id NOT NULL`) + `user_uploads` (`owner_user_id NOT NULL`). Tenancy SEMPRE NOT NULL — todo upload tem dono, zero anônimo. |
| **Filename**         | `{slug}-{uuid4}.{ext}` — slug NFKD ASCII ≤60, uuid4 hyphenated, ext lowercase.                          |
| **Modes**            | `raw` (bytes as-is) · `image` (→AVIF, resize por profile, sem upscale) · `document` (MIME whitelist + ext preservada). |
| **Visibility**       | `public` (UUID4 122-bit é a auth) · `tenant` · `private` + `metadata.acl`.                              |
| **StorageBackend**   | `save_bytes` / `delete_file` / `delete_tree` / `build_url` / `presigned_url` / `key_from_url` + flag `is_remote` + hint `public` (bucket routing). Costura local↔object. |
| **Referência**       | FK single-instance OU join table multi-instance → `org_uploads(id)` / `user_uploads(id)`. URL inline solta = proibido. |
| **Layout em disk/key** | `orgs/{org_id}/{domain}/{entity_id}/...` ou `users/{user_id}/{domain}/{entity_id}/...`.               |

Decisões rápidas:
- **org vs user** → o arquivo é da organização (logo, foto de veículo, banner de evento) ou do usuário antes de existir org (KYC do organizador, avatar)? Org → `org_uploads`; user → `user_uploads`.
- **single FK vs join table** → entidade tem 0/1 do asset → coluna FK; tem N (ordem importa) → join table com `position`.
- **public vs tenant/private** → o conteúdo vaza algo sensível mesmo sem identificar pessoa (CPF, contrato, doc pendente)? Não → `public`; sim → `tenant`/`private` + serve auth-gated.
- **local vs object storage** → default `local`; B2 já implementado (kailos), trocável por config (`storage.backend: b2`). Trocar a impl do `StorageBackend` (B2/S3/Azure/GCS), nunca a assinatura.

## Eixo storage — `StorageBackend` é a costura única

Toda IO de bytes passa por um `StorageBackend`. Hoje `LocalStorageBackend` (NVMe); amanhã object storage, **sem tocar business logic**.

```python
@dataclass
class SaveResult:
    url: str
    etag: str | None = None         # object storage only (B2 ETag/VersionId → UploadMetadata)
    version_id: str | None = None

class StorageBackend(Protocol):
    is_remote: bool   # False → local FileResponse; True → presigned 302 redirect
    # `public` seleciona o bucket no remoto (True=público, False=privado); local ignora.
    async def save_bytes(self, key: str, content: bytes, mime: str | None, *, public: bool) -> SaveResult: ...
    async def delete_file(self, key: str, *, public: bool) -> bool: ...
    async def delete_tree(self, prefix: str) -> bool: ...                         # SEM hint — subtree pode misturar buckets → limpa ambos
    def build_url(self, key: str, *, public: bool) -> str: ...                    # público=URL CDN estável; privado=URL do gate
    async def presigned_url(self, key: str, ttl_seconds: int = 600, *, cache_control: str | None = None) -> str: ...
    # ↑ SEMPRE private bucket; `cache_control` vira `ResponseCacheControl` assinado na URL (o B2 devolve esse
    #   Cache-Control nos bytes — objeto privado não tem nenhum em repouso). Local ignora.
    def key_from_url(self, url: str) -> str | None: ...                           # inverso de build_url (rows legados)
```

| Backend                          | Implementação                                                       | `public`                          | `tenant`/`private`            |
| -------------------------------- | ------------------------------------------------------------------- | --------------------------------- | ----------------------------- |
| `LocalStorageBackend` (hoje)     | grava em `UPLOADS_DIR`, serve via gate handler. `is_remote=False`   | URL estável (gate)                | handler valida auth, serve    |
| `B2BackblazeStorage`             | S3-compatible, endpoint B2 (`aioboto3`). 2 buckets. `is_remote=True`| bucket público + CDN              | bucket privado + presigned    |
| `S3StorageBackend` (AWS)         | mesma API S3                                                        | bucket público + CloudFront       | bucket privado + presigned    |
| `AzureBlobStorageBackend`        | Azure SDK                                                           | container público                 | SAS URL TTL curto             |
| `GcsStorageBackend`              | GCS SDK                                                             | bucket público                    | signed URL TTL curto          |

Seleção por `settings.storage.backend`. **Modelo de dois buckets (B2 implementado — kailos é a referência):** acesso B2/S3 é **bucket-wide** (não há flag público por objeto), então a visibility mapeia em **2 buckets por env** — um público (URL estável/CDN, fetch anônimo) e um privado (presigned-only, atrás do gate). O hint `public: bool` no save/delete/build_url escolhe o bucket; `presigned_url` é sempre o privado. Serving ramifica em `is_remote` (local `FileResponse` vs remoto presigned 302). Coluna `storage_key` guarda o key relativo (handle de delete/presign). Detalhe completo em §8.

---

# Python — implementação de referência

> Copiável as-is (FastAPI + asyncpg + Pydantic + OpenCV + anyio). Em Rust/Go, ver §Rust e §Go — o contrato é o mesmo.

## 1. Decidir o `mode`

```python
# Imagem (qualquer formato in, AVIF out, resize por profile)
result = await save_upload(
    file, *org_dir(org_id), VEHICLES, vehicle_id, PHOTOS,
    mode="image",
    image_profile="full_hd",   # ou "hd" / "original"
)

# Documento (preserva ext, valida MIME whitelist, respeita size cap)
result = await save_upload(
    file, *org_dir(org_id), VEHICLES, vehicle_id, DOCUMENTS,
    base_name="crlv",
    mode="document",
    allowed_mime={"application/pdf"},          # override do default
    max_bytes=api_config.DOCUMENT_MAX_BYTES,
)

# Raw (bytes as-is, sem processamento — WhatsApp media, exports)
result = await save_upload(
    file, *org_dir(org_id), WHATSAPP, WHATSAPP_IN, conversation_id,
    mode="raw",
)

# User-owned (precede qualquer org — ex: KYC/onboarding do usuário)
result = await save_upload(
    file, *user_dir(user_id), ORGANIZER_REQUESTS,
    mode="document",
    allowed_mime={"application/pdf", "image/jpeg", "image/png"},
)
```

Critical:
- `mode="image"` força ext `.avif` e roda OpenCV → resize → encode em thread pool sob `IMAGE_LIMITER` (`CapacityLimiter(2)`, `config/uploads.py`) e REJEITA canvas acima de 50 MP (`assert_pixel_budget`, `MAX_IMAGE_PIXELS`) antes de alocar. Quality fixa `AVIF_QUALITY=80`. Detalhe de decode/alpha: skill `image-processing`.
- `mode="document"` SEM `allowed_mime=` usa `DEFAULT_DOCUMENT_MIME_WHITELIST` (PDF, Office, txt, md, csv, json, rtf). Whitelist customizada substitui.
- `mode="raw"` NÃO valida MIME nem força ext. Reservar para casos onde o caller já validou ou o tipo é arbitrário (WhatsApp inbound, exports gerados pela app).
- `*org_dir(id)` → `orgs/{id}/...`; `*user_dir(id)` → `users/{id}/...`. Nunca string concat manual de path.

## 2. Persistir em `org_uploads` / `user_uploads`

Sempre depois do `save_upload`, criar a row no DB. Org-owned:

```python
file_record = OrgUpload(
    organization_id=org_id,                 # NOT NULL
    owner_user_id=auth.user_id,             # atribuição/ACL, opcional
    entity_type="vehicles",
    entity_id=str(vehicle_id),
    kind=UploadKind.PHOTO,
    url=result.url,
    filename=result.filename,
    mime_type=result.mime_type,
    size_bytes=result.size_bytes,
    width=result.width,
    height=result.height,
    visibility=UploadVisibility.PUBLIC,
)
created = await org_upload_repository.create(conn, file_record)
file_id = created["id"]
```

User-owned é idêntico, trocando `OrgUpload`/`org_upload_repository` por `UserUpload`/`user_upload_repository` e usando `owner_user_id=user_id` (sem `organization_id`). Depois, ligar à entidade:

```python
# Single-instance (logo, banner, avatar, crlv): UPDATE da coluna FK
await organization_repository.update(conn, org_id, {"logo_id": file_id})

# Multi-instance (photos, gallery, documents): INSERT na join table
await vehicle_photo_repository.create(
    conn, vehicle_id=vehicle_id, file_id=file_id, position=next_position,
)
```

## 3. Single FK vs Join Table — como decidir

| Sinal                                              | Use                                                              |
| -------------------------------------------------- | ---------------------------------------------------------------- |
| Entidade tem 0 ou 1 desse asset                    | Coluna FK `{kind}_id UUID NULL REFERENCES org_uploads(id) ON DELETE SET NULL` |
| Entidade tem N do mesmo kind, ordem importa        | Join table `{entity}_files(entity_id, file_id, position, ...)` com `ON DELETE CASCADE` |
| Entidade tem N de kinds diferentes (docs + media)  | Uma join table por kind, ou uma join table com coluna `kind_subtype TEXT` |
| Você está tentado a fazer `JSONB[]` de file inline | **Pare.** Sempre FK (ou, onde o domínio já é JSONB, row de tracking via registrar). |

> FK aponta para `org_uploads(id)` em projetos/casos org-owned e `user_uploads(id)` em casos user-owned (ex: avatar de usuário → `user_uploads`).

Exemplo single-instance:
```sql
ALTER TABLE organizations
    ADD COLUMN logo_id   UUID NULL REFERENCES org_uploads(id) ON DELETE SET NULL,
    ADD COLUMN banner_id UUID NULL REFERENCES org_uploads(id) ON DELETE SET NULL;
```

Exemplo multi-instance:
```sql
CREATE TABLE vehicle_photos (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    vehicle_id  UUID NOT NULL REFERENCES vehicles(id) ON DELETE CASCADE,
    file_id     UUID NOT NULL REFERENCES org_uploads(id) ON DELETE CASCADE,
    position    INTEGER NOT NULL DEFAULT 0,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX ix_vehicle_photos_vehicle_id ON vehicle_photos(vehicle_id);
CREATE INDEX ix_vehicle_photos_file_id ON vehicle_photos(file_id);
```

Critical:
- Join table com `ON DELETE CASCADE` no `entity_id` E no `file_id`: deletar entidade dona limpa join + a tabela de upload. Deletar a row de upload direto limpa as referências (raro, mas previne dangling).
- Single-instance: `ON DELETE SET NULL` no `{kind}_id` para que delete da row de upload apenas zere a referência (não delete a entidade dona).

## 4. Replace pattern — substituir asset existente

Padrão em logos/banners/avatars: user sobe nova versão, antiga deve ser deletada (DB row + arquivo no disk).

```python
async def update_organization_logo(conn, org_id: UUID, file: UploadFile, auth: AuthContext):
    # 1. Carrega referência antiga
    org = await organization_repository.find_by_id(conn, org_id)
    previous_file_id = org.get("logo_id")

    # 2. Salva nova
    result = await save_upload(
        file, *org_dir(org_id), LOGOS,
        fixed_name="logo",
        mode="image",
        image_profile="full_hd",
    )
    new_record = OrgUpload(...)
    created = await org_upload_repository.create(conn, new_record)

    # 3. Atualiza FK na entidade
    await organization_repository.update(conn, org_id, {"logo_id": created["id"]})

    # 4. Limpa antiga (DB + disk)
    if previous_file_id:
        previous = await org_upload_repository.find_by_id(conn, previous_file_id)
        if previous:
            await delete_file_by_url(previous["url"])
            await org_upload_repository.hard_delete(conn, previous_file_id)

    return OrgUploadResponse(**created)
```

Critical:
- Ordem: salva nova → atualiza FK → deleta antiga. Se algo falhar no meio, FK aponta para arquivo válido; pior caso = órfão na tabela de upload (limpado por background job).
- NUNCA delete a antiga primeiro — falha no upload deixa entidade sem asset.

## 5. Delete cascade na entidade

Quando a entidade dona é deletada, queremos limpar arquivos físicos. FK CASCADE cuida do DB; arquivos no disk precisam de ação explícita:

```python
async def delete_vehicle(conn, vehicle_id: UUID, auth: AuthContext):
    # Pega URLs/IDs ANTES do delete (CASCADE vai apagar a row)
    photos = await org_upload_repository.find_by_entity(conn, "vehicles", str(vehicle_id))

    # Delete da entidade — CASCADE limpa vehicle_photos + org_uploads
    await vehicle_repository.hard_delete(conn, vehicle_id)

    # Limpa arquivos no disk (best-effort, fora da transação)
    await delete_directory(*org_dir(auth.organization_id), VEHICLES, str(vehicle_id))
```

Alternativa para domínios sensíveis: pegar URL by URL antes do CASCADE e chamar `delete_file_by_url` para cada. `delete_directory` é atalho quando todo o `{entity}/{entity_id}/` pode ir embora.

## 6. Adicionar nova `kind`

`kind` tem CHECK CONSTRAINT que espelha o `UploadKind` StrEnum, **em cada tabela que o projeto cria** (`org_uploads` e/ou `user_uploads`). Adicionar valor é mudança no mesmo PR:

1. **Migration** ALTER do CHECK (repetir para `user_uploads` se o projeto a tiver):
   ```sql
   ALTER TABLE org_uploads
       DROP CONSTRAINT ck_org_uploads_kind,
       ADD CONSTRAINT ck_org_uploads_kind CHECK (kind IN (
           'logo','banner','avatar','photo','gallery_image','document',
           'attachment','whatsapp_media','export','other',
           'invoice'   -- novo
       ));
   ```
2. **StrEnum** em `models/uploads/upload_jsonb.py`:
   ```python
   class UploadKind(StrEnum):
       ...
       INVOICE = "invoice"
   ```
3. **Repository / route** que cria a row com o novo kind.

Bater tudo = sem schema drift (`check_schema.py` valida `OrgUpload`↔`org_uploads`, `UserUpload`↔`user_uploads`).

## 5b. Delete por URL — a posse é provada antes (decisão 2026-11-13)

`delete_file_by_url(url)` apaga o que a string disser. **NUNCA** chame com URL vinda de body, JSONB
de tenant ou query: um tenant mandaria a URL de arquivo de OUTRA loja. Regras:

- Helper que apaga por URL de JSON controlado pelo tenant (`unregister_*_by_url` e equivalentes)
  recebe `organization_id` e prova a posse: a chave está sob `orgs/<org>/` E existe linha em
  `org_uploads` da MESMA org (e, quando o domínio tem tabela de vínculo, o JOIN com a tabela dona).
  Linha ausente = não apaga, não vaza existência. Modelo kailos: `attachment_service.remove_attachment`,
  `assessment_photos.delete_orphan_photo_files`.
- **Storage depois do COMMIT**: apague o objeto só DEPOIS de a transação do DB confirmar (efeito em
  lista `after_commit`); apagar antes e dar rollback deixa a linha apontando para arquivo morto.
- **Entidade que possui upload**: todo delete dela apaga os BYTES pela camada de storage (B2 incluso,
  todas as versões) e há job de purga para linhas soft-deleted; só apagar a linha deixa o arquivo
  (LGPD) e a conta do bucket crescendo.
- **Lista JSONB de uploads** acrescentada pelo handler é relida `FOR UPDATE` DEPOIS da escrita lenta no
  storage, nunca antes (skill `database` → `tenancy-and-writes.md` §2).
- **Mídia de cliente final** (ex.: foto/áudio que o cliente manda no WhatsApp) é salva `public=False`
  com visibility `tenant` e servida só pelo gate; o gate exige também a permissão de leitura da
  conversa (`conversation:read` ou `conversation:read_all` para `entity_type='whatsapp_conversation'`,
  emporion) além da membership — kailos checa só membership, vale propagar. Cliente web usa
  `useAuthedMedia`/`getBlob` (Bearer), nunca `<img src>` direto. Compartilhado e copiado sem edição:
  `private_link.py`, `presigned_url(cache_control=)`. Arquivo referenciado por URL no chat de IA
  resolve por `services/uploads/upload_access_service.resolve_authorized_upload` (template), nunca por
  path mandado pelo cliente.
- **Índice**: coluna `url` de `org_uploads`/`user_uploads` indexada (parcial `deleted_at IS NULL`).
- **App novo / domínio novo**: `cdn.<domínio>` precisa resolver (CNAME proxied para o host `f<NNN>` do B2
  + regra de transformação de path) ANTES de aceitar upload público.

## 7. Visibility e ACL — quando ativar

Default: tudo é `visibility="public"`. UUID4 unguessable (122 bits) é a "auth" e a rota `/uploads/...` serve sem JWT check.

Subir para `'tenant'` quando o arquivo carrega dados que vazariam mesmo sem identificação de pessoa: CRLV (CPF), contrato (cláusulas), documento de organizer pendente de aprovação.

```python
file_record = OrgUpload(
    ...,
    visibility=UploadVisibility.TENANT,
    metadata=UploadMetadata(
        acl=UploadAcl(roles=["admin", "finance"]),    # opcional: refinamento dentro da org
    ),
)
```

Subir para `'private'` quando só o owner pode acessar (export pessoal, draft pré-publicação).

A rota `/uploads/{path}` resolve a tabela pelo prefixo do path (`orgs/` → `org_uploads`, `users/` → `user_uploads`), carrega a row pelo `url`/path, e aplica:

```python
async def serve_upload(conn, url_path: str, auth: AuthContext) -> Response:
    repo = org_upload_repository if url_path.startswith("orgs/") else user_upload_repository
    row = await repo.find_by_url(conn, url_path)
    if not row:
        raise NotFoundError(...)

    if row["visibility"] == "tenant":
        if "organization_id" in row and auth.organization_id != row["organization_id"]:
            raise ForbiddenError(...)
        acl = (row["metadata"] or {}).get("acl") or {}
        if acl.get("roles") and not (set(auth.roles) & set(acl["roles"])):
            raise ForbiddenError(...)
        if acl.get("user_ids") and str(auth.user_id) not in acl["user_ids"]:
            raise ForbiddenError(...)
    elif row["visibility"] == "private":
        if auth.user_id != row["owner_user_id"]:
            raise ForbiddenError(...)

    return FileResponse(...)
```

Em B2: o arquivo `tenant`/`private` mora no bucket privado e a MESMA rota do gate, após os checks acima, pega o **link privado estável** (`services/uploads/private_link.py::get_private_link`, §8 item 6) e responde **302 redirect** cacheável para o private bucket (`is_remote=True`) — sem endpoint `/url` separado.

## 8. Migration checklist — local FS → object storage (B2 implementado; S3 / Azure / GCS análogos)

**Implementado no kailos (referência).** O seam vive em `config/storage.py`; o módulo `config/uploads.py` chama o singleton `storage`. Trocar `backend: local` → `b2` no yaml + popular `.env` liga o B2 sem tocar business. Shape concreto:

1. **Config** (`StorageSettings` em `config/settings.py`, skill `python-config-bootstrap`):
   - `storage:` block nos 3 yamls (`{local,staging,prod}`) + no yaml de teste: `backend: "local" | "b2"`, `b2_endpoint_url`, `b2_region`, **`b2_public_bucket`** + **`b2_private_bucket`** (DOIS buckets), `b2_public_base_url`. Default `backend: local`, campos B2 vazios.
   - Secrets em `.env.example` (vazias): `B2_KEY_ID` / `B2_APP_KEY` (RESTRICTED multi-bucket key — master key NÃO funciona na S3 API). `_opt()` no `Settings`.
   - **Validator fail-fast** (`@model_validator(mode="after")`): se `backend=="b2"`, exige endpoint + AMBOS os buckets + public_base + as 2 secrets; senão o primeiro upload daria 500 fundo no request path.
2. **Interface** (`config/storage.py` — ver §Storage para a assinatura completa com `is_remote`, hint `public`, `SaveResult`, `key_from_url`).
3. **Implementações**:
   - `LocalStorageBackend` (`is_remote=False`) — mkdir + `anyio.Path.write_bytes`; delete via `unlink`/`rmtree`. **Lê `UPLOADS_DIR` por chamada** (nunca cacheia em `__init__` — fixtures de teste mutam o path em runtime). `build_url`/`presigned_url` = URL do gate (sem expiry); hint `public` é no-op.
   - `B2BackblazeStorage` (`is_remote=True`) — `aioboto3.Session` cacheada no `__init__` (offline, barato); **client por operação** (`async with session.client("s3", endpoint_url=, config=Config(signature_version="s3v4", s3={"addressing_style":"path"}))`), aiobotocore reusa o pool. `_bucket(public)` escolhe público/privado. `save_bytes` = `put_object` capturando `ETag`/`VersionId` → `SaveResult`. **`delete_file`/`delete_tree` apagam TODAS as versões** (`list_object_versions` paginado + `delete_objects` em lotes ≤1000) — bucket B2 é versionado por default. `presigned_url` = `generate_presigned_url("get_object", ...)` sempre no private bucket, TTL clamped a 604800s (7 dias, teto SigV4). `delete_tree` varre AMBOS os buckets (subtree pode misturar).
4. **Factory em `config/storage.py`** (selecionada por `settings.storage.backend`):
   ```python
   storage: StorageBackend = build_storage_backend()
   ```
   `save_upload(file, ..., public: bool = True)` chama `storage.save_bytes(key, content, mime, public=public)` no fim e devolve `UploadResult` com `storage_key`/`etag`/`version_id`. CRLV/documento passa `public=False`. Deletes via `delete_file_by_url(url, *, public=...)` / `delete_directory(*parts)`.
5. **Coluna `storage_key`** (migration dbmate, nullable, sem index): handle canônico para delete/presign — a URL sozinha não basta (presigned expira). Persistida no `create`/`update` (COALESCE) do repository; `key_from_url` cobre rows legados (sem backfill). Os create-sites passam `storage_key=result.storage_key`.
6. **Serving** (`routes/files/files.py::_serve_gated`, `response_model=None` na rota — o union de retorno quebra o response model do FastAPI): a MESMA visibility-gate roda para os dois backends; depois ramifica em `storage.is_remote` — local → `FileResponse` do disco; remoto → `RedirectResponse(link.url, 302, headers={"Cache-Control": f"private, max-age={link.redirect_max_age(now)}"})` com `link = await get_private_link(storage, key)` (private bucket; o B2 serve os bytes, a API só assina após o gate). **Link privado estável (egress, kailos 2026-10-23):** presign novo a cada pedido = URL diferente a cada vez (a assinatura carrega o segundo) + objeto privado sem Cache-Control ⇒ o navegador nunca reaproveita (medido: 174 arquivos do inbox baixados 2.734× num dia). Canônico `services/uploads/private_link.py`: UM link por arquivo por dia no Valkey (`upload:private_link:{storage_key}`, orjson `{url, expires_at}`, `SET NX EX` = vida − 2 h, primeiro writer vence entre workers); link de 26 h assinado com `cache_control="private, max-age=93600, immutable"`; o 302 leva `private, max-age=` até ~10 min antes do link vencer; Valkey fora = link novo com os mesmos headers (fail-open, nunca 500). Trade-off aceito pelo usuário: link vazado vale ~1 dia em vez de 10 min. Recebe o `storage` por parâmetro (teste monkeypatcha o do módulo da rota). **Exceção:** gate dedicado a documento de identidade/KYC (aberto 1–2×, ex. nexarena `private_uploads.py`) mantém o presign curto a cada pedido — cache não economiza nada ali e só alarga a janela de um link vazado. Bloco de existência em disco fica sob `if not storage.is_remote`. Públicos no B2 NÃO passam por aqui (a `url` armazenada aponta direto pro bucket público).
7. **Valores armazenados por visibility (B2):** `public` → `url = build_url(key, public=True)` (URL pública/CDN, frontend bate direto), `storage_key = key`. `tenant`/`private` → `url = build_url(key, public=False)` = URL do gate (find_by_url + rota resolvem; a rota presigna+302), `storage_key = key`.
8. **Provisionamento (console B2, no flip):** **convenção canônica de nome** `{project}-{env}-{public|private}` — matriz de 6 buckets (`{local,staging,prod}` × `{public,private}`): `{project}-local-public`/`-private`, `{project}-staging-...`, `{project}-prod-...`. **Nomes B2 são únicos GLOBALMENTE** (entre todas as contas) → se colidir, prefixe um token curto da conta (`{project}-{token}-{env}-{vis}`); o nome limpo é o default, o token só quando recusado. Bucket `public` = allPublic, `private` = allPrivate; ambos versionados + lifecycle "keep last version" como backstop. UMA restricted key multi-bucket (via CLI pra escopar exatamente os 2; a UI só restringe a 1 bucket → use "All"). **CDN (prod/staging): `b2_public_base_url` = custom domain Cloudflare na frente do bucket público** — **UM único** CNAME **proxied** `cdn.{domain}` → `f<NNN>.backblazeb2.com` (NNN = cluster da região; confirme na URL nativa do bucket) + Cache Rule "Cache Everything". O bucket vai no _path_ (`https://cdn.{domain}/file/{project}-{env}-public`), então **o mesmo hostname serve todos os envs** (staging e prod) — só o bucket muda; um CNAME, uma Cache Rule, zero duplicação (e replica igual nos próximos projetos). Egress B2→Cloudflare grátis (Bandwidth Alliance). Privado NUNCA via CDN — presigned-direto pelo gate. Em dev/local fica o endpoint S3 cru (sem CDN). Região é única por conta. Migration de dados em prod: script sobe arquivos locais + atualiza `url`/`storage_key` em batch; em dev, reupload.

## 9. Frontend — hook e mutation

```typescript
// 1. Validator (sempre, idêntico nos 3 projetos)
const { validate } = useFileUpload({
  maxBytes: 10 * 1024 * 1024,
  allowedMime: ["image/png", "image/jpeg", "image/webp"],
  allowedExt: [".png", ".jpg", ".jpeg", ".webp"],
});

// 2. Mutation customizada por feature (TanStack Query)
const uploadLogoMutation = useMutation({
  mutationFn: async (file: File) => {
    const form = new FormData();
    form.append("file", file);
    const res = await client.post<OrgUploadResponse>(
      `/organizations/${orgId}/branding/logo`, form
    );
    return res.data;
  },
  onSuccess: (data) => { ... },
  onError: (err: UploadError) => toast.error(err.message),
});

// 3. Handler
const onPick = async (file: File) => {
  const check = validate(file);
  if (!check.ok) { toast.error(check.error); return; }
  await uploadLogoMutation.mutateAsync(check.file);
};
```

Para chat de agente: a feature monta o `FormData` e chama `client.upload` via `useUploadMutation` (`hooks/useFileUpload.ts`, progresso real) com sessionId/modelId; `useFileUpload` segue validator-only (`frontend/references/file-upload.md`).

## 9b. Arquivos grandes no B2 (multipart / stream) — pesquisa 2026-10-14

Limites oficiais (https://www.backblaze.com/docs/cloud-storage-large-files,
https://www.backblaze.com/apidocs/s3-upload-part):

| Caso | Limite |
| --- | --- |
| PUT único (`put_object` / `b2_upload_file`) | até **5 GB** |
| Large file (multipart) | 5 MB a **10 TB** por arquivo |
| Parte | 5 MB a 5 GB (a última pode ser menor), **máx. 10.000 partes**, mínimo 2 |
| Teto prático | tamanho da parte × 10.000 (100 MB → ~1 TB) — escolha a parte pelo pior caso |

- `save_bytes(key, content: bytes)` é para arquivo **pequeno** (upload de usuário com size cap). Arquivo
  grande ou de tamanho desconhecido (export, dump, vídeo longo) **nunca** vira `bytes` em memória: use
  multipart em stream — `client.upload_fileobj(fileobj, bucket, key, Config=TransferConfig(multipart_threshold=…, multipart_chunksize=…))`
  no aioboto3 (memória ≈ chunk × concorrência) — ou o `b2` CLI fora do processo da app.
- **Checksum (armadilha real):** boto3/botocore ≥1.36 (aioboto3 recente) manda CRC32 por padrão como
  trailer `aws-chunked`/`STREAMING-UNSIGNED-PAYLOAD-TRAILER`; há relatos do B2 rejeitando
  (`Unsupported header 'x-amz-checksum-crc32'`, "Checksum Type mismatch" no multipart). Ao introduzir
  multipart/stream, configure `Config(request_checksum_calculation="when_required", response_checksum_validation="when_required")`
  e valide contra o bucket real antes de confiar.
- **Stream de tamanho desconhecido** (`pg_dump | …`): `put_object` exige Content-Length → sempre multipart
  (bufferiza 1 parte, envia, repete, `CompleteMultipartUpload`). Alternativa robusta: arquivo temporário +
  upload (permite validar e reenviar).
- **Upload interrompido é cobrado** (as partes ficam guardadas). Aborte (`AbortMultipartUpload` /
  `b2 file large unfinished cancel`) ou use regra de ciclo de vida
  `daysFromStartingToCancelingUnfinishedLargeFiles`.
- **Chaves de aplicação** podem ser restritas a bucket + `namePrefix`; o fluxo multipart inteiro exige `writeFiles`,
  listar uploads exige `listFiles`. Chave restrita por prefixo pode tomar 403 em `ListBuckets`/`HeadBucket` no boot.
- **Ciclo de vida** (https://www.backblaze.com/docs/cloud-storage-lifecycle-rules): por `fileNamePrefix`,
  granularidade de 1 dia, avaliado 1×/dia; "esconder" é o que expira a versão atual. Hoje a frota NÃO usa
  regra de painel — a retenção dos backups é feita pelo próprio job (decisão 2026-10-14).
- **Pasta `backups/` na raiz do bucket privado é reservada** ao serviço `pg-backup` (fora do `b2_key_prefix`
  `prod/`/`staging/`). Código da app nunca grava nem apaga lá. Ver skill `database` → `references/backup-b2.md`.

## 9c. Arquivo grande do usuário: sessão em chunks (padrão da frota 2026-11-16)

**Por quê.** Os 6 domínios passam pela Cloudflare (proxy laranja): **100 MB por request** e **~100 s** para a
origem responder (senão 524). O nginx (app + gateway) corta em **20 MB por request de propósito** — nenhuma
rota aceita corpo grande. Incidente: vídeo de 20 s do iPhone (38 MB) no inbox do kailos → 413; atrás dele havia
mais três travas (tmpfs `/tmp` de 64 MB no backend, `await file.read()` + `put_object` único com worker morto
acima de 700 MB RSS, transcode dentro do request).

**Limites (backend `config/api.py` = fonte; front `lib/api/upload-limits.ts` espelha):**

| O quê | Teto |
|---|---|
| Request (nginx/Cloudflare) | 20 MB — não mexer |
| Arquivo > `UPLOAD_CHUNK_BYTES` (8 MiB) | sessão em chunks de 8 MiB |
| Imagem | `IMAGE_MAX_BYTES` 20 MB |
| Vídeo/PDF/documento/áudio que só é guardado | `FILE_MAX_BYTES` 500 MB (`DOCUMENT_MAX_BYTES = FILE_MAX_BYTES`; `raw` usa como teto padrão) |
| Arquivo lido inteiro na RAM (import xlsx/csv, extrato, OFX, GPX, som/voz) | teto próprio pequeno (5–20 MB) |
| Rota pública sem login | direta, ≤ 18 MB (`direct: true` no cliente) |
| WhatsApp saída (Meta) | imagem ≤ 5 MB (recomprime JPEG), vídeo ≤ 16 MB (converte), documento ≤ 100 MB, áudio ≤ 16 MB |

**Protocolo** (estilo tus, sem dependência nova; prefixo próprio porque `/api/v1/uploads/*` é o gate de arquivos):
- `POST /api/v1/upload-sessions` `{filename, mime_type, size_bytes}` → 201 `{id, chunk_bytes, offset, expires_at}`;
  413 acima do teto da categoria (`image/*` → imagem, resto → arquivo); 429 acima da cota (10 sessões / 2 GB por usuário).
- `PUT /api/v1/upload-sessions/{id}?offset=N` corpo cru ≤ `chunk_bytes`, gravado em append com `fcntl.flock`
  (vários workers) → `{offset}`; 409 `{detail, offset}` = cliente ressincroniza; chunk repetido = idempotente;
  passou do declarado = 400 e descarta.
- `GET …/{id}` → `{id, offset, size_bytes, state, error}` com `uploading|complete|processing|ready|failed`.
- `DELETE …/{id}` → 204.
- Rota de domínio: `file_upload_id` no lugar de `file` via `make_staged_or_direct_file(user_key_dep)` — devolve
  `StagedUploadFile` (com `.path`, abre o artefato `prepared` quando existe) e só descarta a sessão se a rota deu certo
  (erro = sessão fica para o "Tentar de novo"). Lista de arquivos (`files`) segue direta (imagens já reduzidas no cliente).
  - **Ordem dos parâmetros:** `file: UploadFile = Depends(staged_file)` vem DEPOIS da dependência de permissão
    (`require_*`/`Depends(require_event_permission(...))`). O FastAPI resolve as dependências na ordem declarada e
    a do arquivo responde 400 sem arquivo — antes da permissão, o papel negado recebe 400 em vez de 403 (matriz de
    permissões do nexarena pegou, 2026-11-16).
  - **Lista que precisa de arquivo grande** (anexos de OS com vídeo): a rota aceita também UM arquivo via
    `optional_staged_file` e o front manda um arquivo por request (`client.upload` com `file`), em sequência.
    Lista que fica direta e pode passar de 20 MB somados (KYC) ganha teto por arquivo ≤18 MB + checagem da SOMA
    no front (`DIRECT_MAX_BYTES`) — nunca o 413 cru do nginx.
  - **Campos do FormData com o nome EXATO do backend** (snake_case) quando a chamada vai por `client.upload`:
    o XHR não transforma chave (o `request()` sim). camelCase ali = 422 sempre (form de organizador do nexarena,
    0 pedidos em prod até 2026-11-16).
- **Staging** em `UPLOAD_STAGING_DIR/{user}/{id}/` (`meta.json` + `data` + `prepared`), volume nomeado
  `upload-staging:/app/upload-staging` criado no Dockerfile com dono `app` (o bind `./backend/uploads` é root em
  alguns hosts). TTL 6 h; varredura ao criar sessão e no startup. Fora do Valkey (`allkeys-lru` despeja estado).
- **Processamento pesado** (transcode) roda em background sobre a sessão: `processing → ready|failed`, o cliente
  consulta o `GET` a cada 2 s. Nunca dentro do request (524 da Cloudflare). Quando o passo seguinte é a ação do
  usuário (enviar), o SERVIDOR a conclui com o contexto recebido (idempotente, falha visível com reenviar): o
  PWA do iOS recarrega no meio (kailos 2026-11-27). Ex.: WhatsApp `POST /whatsapp/media/prepare` com `send`.
- **Destino:** `save_upload` checa `file.size` antes de ler; `raw`/`document` > 16 MiB vão por
  `StorageBackend.save_fileobj` (B2: `upload_fileobj` + `TransferConfig` 16 MiB × 2, checksum `when_required`;
  local: `copyfileobj` em thread). Envio para terceiro (Meta) a partir do arquivo local (`CurlMime(local_path=)`),
  nunca baixando de volta do B2 para a RAM.

**Fonte canônica (byte-idêntica na frota):** backend `services/uploads/upload_sessions.py` + teste
(`shared-backend/`), frontend `lib/api/chunked-upload.ts` + `lib/api/upload-limits.ts` + teste (`shared-widgets/`).
Por app fica só o adaptador: montar o router com a auth do app, a sweep no lifespan, o `ApiClient.upload` chamando
`stageLargeFormFile` com o transporte do app e as rotas de domínio usando a dependência.

## 10. Pitfalls

- **Nunca** `orjson.loads`/`orjson.dumps` manual sobre `metadata` JSONB — asyncpg + Pydantic já resolvem.
- **Nunca** levantar `ValueError`/`AlreadyExistsError` para MIME inválido. Sempre `BadRequestError`.
- **Nunca** confiar em `file.content_type` sem validação — browsers mandam o que quiserem. Whitelist é defesa.
- **Nunca** relaxar a coluna de tenancy para `NULL` — arquivo do usuário vai em `user_uploads`, da org em `org_uploads`.
- **Nunca** colocar mutation no `useFileUpload` (validator-only). O envio com progresso é `useUploadMutation` + `ApiClient.upload` (XHR, `onProgress`) — ver `frontend` → `file-upload.md`.
- **Nunca** servir arquivo `visibility != 'public'` direto pelo nginx sem passar pelo gate da API.
- **B2/S3 — nunca** usar a master application key na S3 API (não funciona); só restricted/multi-bucket key (`B2_KEY_ID`/`B2_APP_KEY`).
- **B2/S3 — nunca** misturar `public` e `private` no mesmo bucket: acesso é bucket-wide ⇒ 2 buckets por env (público + privado), o hint `public` roteia.
- **B2 — nunca** `delete_object` simples num bucket versionado esperando limpar (só esconde a última versão): apague TODAS as versões (`list_object_versions` + `delete_objects`), senão a história é cobrada.
- **B2 — nunca** presigned TTL > 604800s (7 dias, teto SigV4) nem cachear um client global mutável — abra client por operação (a `Session` é cacheada, o pool é reusado).
- **B2 público — nunca** `b2_public_base_url` = endpoint S3 cru (`https://s3.<region>...`) em prod/staging: serve sem CDN e paga egress. Use custom domain Cloudflare (`https://cdn.{domain}/file/{project}-{env}-public`; **um CNAME proxied** `cdn.{domain}` → `f<NNN>.backblazeb2.com` serve todos os envs pelo bucket no path). Privado nunca em CDN — presigned-direto.
- **Serving remoto — nunca** presignar a cada request no gate (URL nova ⇒ zero cache no navegador ⇒ egress B2 multiplicado): link estável por janela via `get_private_link` + 302 com `Cache-Control: private`. Link estável só DEPOIS do gate de auth (é o bearer do arquivo).
- **Serving remoto — nunca** esquecer `response_model=None` na rota que pode retornar `FileResponse | RedirectResponse` (o union quebra o response model do FastAPI no boot).
- **Nunca** `delete_file_by_url` com string de body/JSONB de tenant — §5b (posse provada, storage depois do commit).
- **Nunca** ON DELETE CASCADE em todas as FKs sem pensar — replace pattern requer cascade controlado.
- **Trigger de `updated_at`** em `org_uploads`/`user_uploads` é gerenciado pelo `update_updated_at_column()` BEFORE UPDATE. NUNCA setar `updated_at` em UPDATE manual.
- **`avif_quality`** está fixa em 80 (constante `AVIF_QUALITY`). Não parametrizar por call — uniformidade > flexibilidade.
- **`fixed_name`** vs `base_name`: ambos viram slug. `fixed_name` é semântico ("logo", "banner"), `base_name` aceita o filename do user. Use `fixed_name` para single-instance e `base_name` para multi-instance.

---

# Rust — contrato idiomático

Mesmo contrato (§0), idioma Rust. Sem app inteiro — assinaturas + decisões.

**Libs:** `axum`/`actix-web` (multipart), `sqlx` (Postgres, `org_uploads`/`user_uploads`), `image` + `ravif` (ou `libavif-sys`) p/ AVIF, `aws-sdk-s3` (B2/S3 — endpoint custom p/ B2), `uuid`, `unicode-normalization` (slug NFKD), `tokio`.

```rust
#[async_trait::async_trait]
pub trait StorageBackend: Send + Sync {
    async fn save_bytes(&self, key: &str, content: &[u8], mime: Option<&str>) -> anyhow::Result<String>;
    async fn delete_file(&self, key: &str) -> anyhow::Result<bool>;
    async fn delete_tree(&self, prefix: &str) -> anyhow::Result<bool>;
    fn build_url(&self, key: &str) -> String;
    async fn presigned_url(&self, key: &str, ttl: std::time::Duration) -> anyhow::Result<String>;
}

pub struct LocalStorage { base: std::path::PathBuf, http_prefix: String }
pub struct B2BackBlazeStorage { /* aws_sdk_s3::Client + buckets */ }  // TODO: depois

pub enum Mode { Raw, Image, Document }

pub struct UploadResult {
    pub url: String, pub filename: String,
    pub mime_type: Option<String>, pub size_bytes: i64,
    pub width: Option<i32>, pub height: Option<i32>,
}

// validate → (encode AVIF se Image) → storage.save_bytes(key, &bytes, mime)
pub async fn save_upload(/* field multipart, path_parts: &[&str], mode: Mode, opts */)
    -> Result<UploadResult, UploadError> { todo!() }
```

**Filename:** `slugify` = NFKD → ASCII lower → `[a-z0-9]+`→`-`, ≤60, + `Uuid::new_v4()` + ext lower.
**Gotchas:**
- Multipart é **streaming**: leia em chunks com cap (`http_body`/`axum` limit), enforce `max_bytes` enquanto lê — não bufferize ilimitado.
- Encode de imagem (`image`+`ravif`) é CPU-bound → `tokio::task::spawn_blocking`. Nunca no executor async.
- MIME: whitelist + sniff (`infer` crate) p/ documentos; `Content-Type` do cliente é hint, não confiança.
- `sqlx` JSONB (`metadata`) via `sqlx::types::Json<T>` — sem serde manual no boundary do DB.
- MIME/size inválido → 400, nunca 500.

---

# Go — contrato idiomático

Mesmo contrato (§0), idioma Go.

**Libs:** `net/http` (ou `echo`/`chi`) p/ multipart, `pgx` (Postgres, `org_uploads`/`user_uploads`), AVIF via `github.com/gen2brain/avif` (ou cgo `libavif`; `disintegration/imaging` p/ resize), `aws-sdk-go-v2/s3` (B2/S3), `github.com/google/uuid`, `golang.org/x/text/unicode/norm` (slug NFKD).

```go
type StorageBackend interface {
    SaveBytes(ctx context.Context, key string, content []byte, mime string) (string, error)
    DeleteFile(ctx context.Context, key string) (bool, error)
    DeleteTree(ctx context.Context, prefix string) (bool, error)
    BuildURL(key string) string
    PresignedURL(ctx context.Context, key string, ttl time.Duration) (string, error)
}

type LocalStorage struct{ Base, HTTPPrefix string }
type B2BackBlazeStorage struct{ /* s3.Client + buckets */ } // TODO: depois

type Mode string
const ( ModeRaw Mode = "raw"; ModeImage Mode = "image"; ModeDocument Mode = "document" )

type UploadResult struct {
    URL, Filename string
    MimeType      *string
    SizeBytes     int64
    Width, Height *int
}

// open → enforce max_bytes → (AVIF encode se Image) → storage.SaveBytes
func SaveUpload(ctx context.Context, fh *multipart.FileHeader, pathParts []string, mode Mode) (UploadResult, error) {
    panic("todo")
}
```

**Filename:** slug = NFKD → ASCII lower → `[a-z0-9]+`→`-`, ≤60, + `uuid.NewString()` + ext lower.
**Gotchas:**
- `http.MaxBytesReader` + `r.ParseMultipartForm(maxMemory)` — cap explícito de tamanho.
- Encode/resize de imagem é CPU-bound → goroutine/worker pool; não bloqueie o handler em lote.
- MIME: `http.DetectContentType` (sniff 512 bytes) + whitelist; `Content-Type` do cliente é hint.
- `pgx` JSONB (`metadata`) via `json.RawMessage`/`pgtype` — sem marshalling fora do boundary.
- MIME/size inválido → 400, nunca 500.

---

# Decision trees

**Qual tabela?**
```
arquivo pertence a uma organização?
  ── sim ─────────────────────────────▶ org_uploads  (organization_id NOT NULL)
  └── não (do usuário, talvez antes de org) ─▶ user_uploads (owner_user_id NOT NULL)
```

**Single FK vs join table?**
```
entidade tem no máximo 1 desse asset?
  ── sim ───────────────────────────▶ coluna FK {kind}_id  (ON DELETE SET NULL)
  └── N do mesmo kind (ordem importa) ─▶ join table {entity}_files(file_id, position)  (ON DELETE CASCADE)
```

**public vs tenant/private?**
```
o conteúdo vaza algo sensível mesmo sem identificar a pessoa? (CPF, contrato, doc pendente)
  ── não ───────────────────────────────▶ public   (UUID4 122-bit é a auth; serve direto)
  ── sim, qualquer um da org/tenant vê ──▶ tenant   (+ metadata.acl p/ refinar)
  └── sim, só o dono ────────────────────▶ private
```

**local vs object storage?**
```
hoje ─▶ sempre LocalStorageBackend (NVMe).
migração ─▶ trocar a impl do StorageBackend (B2/S3/Azure/GCS), NUNCA a assinatura de save_upload. Ver §8.
```

---

# Pitfalls — universais (toda linguagem / todo storage)

- **Nunca** gravar bytes/URL fora de `save_upload` + `StorageBackend`. Boundary única de IO.
- **Nunca** tenancy `NULL` — arquivo do user → `user_uploads`, da org → `org_uploads`. Zero anônimo/untracked.
- **Nunca** confiar no `Content-Type` do cliente — whitelist (+ sniff) é a defesa.
- **Nunca** encodar/redimensionar imagem no executor async/handler — sempre thread/goroutine dedicada (CPU-bound).
- **Nunca** URL de upload inline solta — sempre FK/join → `org_uploads(id)` / `user_uploads(id)`.
- **Nunca** servir `visibility != 'public'` direto (nginx/bucket público) sem passar pelo gate de auth.
- **Nunca** MIME/size inválido como 500 — é 400 (bad request).
- **Nunca** criar `kind` nova sem atualizar o CHECK constraint (em cada tabela do projeto) + o enum no mesmo PR.
- AVIF quality fixa (80); slug ≤60 + uuid4 full-length sempre. Uniformidade > flexibilidade.
