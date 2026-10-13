# CI/CD — Guía y recomendaciones

Este documento explica cómo está optimizado el pipeline de GitLab y qué hacer
cuando los jobs se quedan en `pending` por falta de runners o de minutos.

## Por qué optimizar el consumo de minutos

GitLab.com (plan free) otorga **400 compute-minutes al mes por namespace**. Si
se agotan —o si no hay runners disponibles— los jobs quedan en **`pending`
indefinido** aunque el código esté perfecto (síntoma: `build`/`test`/`lint` en
`pending`, sin runner asignado). Reintentar no ayuda hasta que haya runner/minutos.

## Qué se optimizó en `.gitlab-ci.yml`

- **`workflow.rules`**: solo se crean pipelines para **MRs** y para pushes a
  `develop`/`main`. Antes, un push a una rama `feature/*` con MR abierto corría
  el pipeline **dos veces** (branch pipeline + MR pipeline).
- **`needs: []` en `lint` y `test`**: corren en **paralelo**; `build` espera a
  ambos con `needs: [lint, test]` en vez de esperar el stage completo.
- **`cache.key` por `package-lock.json`**: el cache de `node_modules` solo se
  invalida cuando cambian las dependencias.
- **`interruptible: true`**: si llega un push nuevo, GitLab cancela el pipeline
  anterior (no se pagan minutos de trabajo obsoleto).
- **`retry`** en fallos **transitorios de infraestructura**
  (`runner_system_failure`, `stuck_or_timeout_failure`, `unknown_failure`). El job
  `build`, que es idempotente (solo compila, no publica), reintenta también ante
  `script_failure` (cubre el típico `HTTP 500` de Gitaly al clonar).

## Runners: recomendación para un equipo de 3

1. **Shared runners (por defecto)** + pipeline optimizado. Es lo más simple y
   suele alcanzar para un capstone.
2. **Runner self-managed en la VM de Azure** como respaldo (o principal). Ventajas:
   minutos gratis e ilimitados y no depende de laptops.
   - Registrar: *grupo → Build → Runners → New project/group runner*, elegir
     executor `docker` y obtener el token.
   - En la VM: instalar `gitlab-runner` (o correrlo en un contenedor) y registrar
     con `--executor docker`.
   - Opcional: etiquetar el runner (p. ej. `azure-vm`) y usar `tags` en los jobs
     para forzar su uso, o dejarlo sin tags para que compita con todos.
   - **Importante:** un runner self-managed **solo ejecuta jobs mientras la máquina
     esté encendida**. Si la VM se apaga fuera de clase, los jobs vuelven a esperar.
3. **VPS siempre-encendido** (~$5/mes) solo si necesitan runners garantizados.
4. No depender de la laptop de un integrante (frágil por diseño).

## Diagnóstico rápido

- Ver cuota: *grupo → Settings → Usage Quotas → CI/CD minutes*.
- Ver si un job tiene runner: página del pipeline → job → *Runner*.
- Si el job está `pending` mucho tiempo: revisar cuota; reintentar solo cuando
  haya runner disponible.
