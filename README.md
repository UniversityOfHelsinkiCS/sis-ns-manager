# sis-ns-manager

Kubernetes namespace manager for the University of Helsinki SIS infrastructure.

## DEV

```bash
cd sis-ns-manager-source
npm install
npm run dev
```

The dev server starts at `http://localhost:5173` with hot module replacement enabled.

### Production build

```bash
npm run build
```

Output is written to `sis-ns-manager-frontend/dist/`.

## Labels

### `sis-ns-manager/sync-ignore`

Set this label to `"true"` on a namespace to exclude it from being checked by the syncer.
