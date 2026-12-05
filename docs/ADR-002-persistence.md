# ADR-002 — PostgreSQL + Prisma

## Status
Implemented in the current source (team approval status not recorded)

## Context
Qaryati stores structured village information and related records. The data has relationships and integrity requirements, including village ownership of related records, unique constraints, and geographic relations between villages.

The application also needs a maintainable way to access the database from its Node.js backend.

## Decision
Use **PostgreSQL** as the relational database and **Prisma ORM** as the primary data-access layer.

Use Prisma's typed queries and mutations for normal application database operations. For the latest-population aggregation, use a **parameterized raw SQL query through Prisma** where the required aggregation is more suitably expressed in SQL.

## Data-access diagram

```mermaid
flowchart TB
    A["Qaryati application modules"]
    B["Prisma Client / ORM"]
    C["Parameterized raw SQL<br/>executed through Prisma"]
    D[("PostgreSQL database")]
    E["Village and related records"]
    F["Latest population aggregation"]

    A -->|"Normal typed queries and mutations"| B
    B -->|"Database operations"| D
    A -->|"Aggregation request"| C
    C -->|"Parameterized query via Prisma"| D
    D --- E
    D --- F
```

## Consequences

### Benefits
- PostgreSQL provides relational constraints and transaction support.
- Prisma provides typed database access and integrates with the Node.js application.
- The raw SQL exception supports the latest-population aggregation without replacing Prisma as the primary data-access layer.

### Trade-offs
- ORM abstractions may be less convenient for advanced or specialized SQL operations.
- Raw SQL requires careful parameterization and should be kept narrowly scoped.
- Database schema changes must be coordinated with Prisma schema and migrations.

## Revisit this decision when
Reassess the data-access approach if query complexity, performance requirements, or database-specific features make the current balance between Prisma and raw SQL unsuitable.
