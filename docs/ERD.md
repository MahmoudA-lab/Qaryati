# Qaryati database

Each village owns six kinds of records. Two foreign keys on `VillageRelation` let a village appear at either end of a geographic relationship. The diagram shows keys and selected descriptive fields. The [Prisma schema](../prisma/schema.prisma) lists every column and default.

```mermaid
erDiagram
    Village ||--o{ VillageName : has
    Village ||--o{ PopulationRecord : has
    Village ||--o{ HistoricalEvent : records
    Village ||--o{ Landmark : contains
    Village ||--o{ EconomyItem : lists
    Village ||--o{ PublicFacility : contains
    Village ||--o{ VillageRelation : "villageAId"
    Village ||--o{ VillageRelation : "villageBId"
    User ||--o{ VillageRelation : creates
    User ||--o{ AuditLog : performs

    Village {
        String id PK
        String slug UK
        String currentNameAr
        String governorate
        VillageStatus status
    }
    VillageName {
        String id PK
        String villageId FK
        String name
        NameType type
    }
    PopulationRecord {
        String id PK
        String villageId FK
        Int year
        Int population
        String source
    }
    HistoricalEvent {
        String id PK
        String villageId FK
        String title
    }
    Landmark {
        String id PK
        String villageId FK
        String name
    }
    EconomyItem {
        String id PK
        String villageId FK
        String name
    }
    PublicFacility {
        String id PK
        String villageId FK
        String name
    }
    VillageRelation {
        String id PK
        String villageAId FK
        String villageBId FK
        String createdById FK
        String relationType
    }
    User {
        String id PK
        String email UK
        Role role
    }
    AuditLog {
        String id PK
        String userId FK
        String entityType
        String entityId
        String action
    }
```

- Each population record is unique by village, year and source. Different sources can report a population for the same village and year.
- The API sorts the two village IDs before saving a relation. The database enforces a unique pair and rejects a village linked to itself.
- Deleting a village cascades to its six kinds of records and to every relation that references it. Audit entries and village relations restrict deletion of their referenced user.
- In an audit entry, `userId` identifies the actor. The application uses `entityType` and `entityId` to identify the affected record across different tables.
