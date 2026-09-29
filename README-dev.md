# Developer Notes

## Database Migrations (Prisma)

Do **NOT** execute migrations during the project skeleton setup phase. 
Once business logic development begins, you can run migrations against your local database using the following command:

```bash
npx prisma migrate dev --name init
```

This will apply the `schema.prisma` definitions to your PostgreSQL database.
