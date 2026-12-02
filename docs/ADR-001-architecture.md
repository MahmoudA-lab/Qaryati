
# Qaryati System Architecture

```mermaid
flowchart TB
    Client["Client / Swagger UI"]

    subgraph API["Express.js REST API"]
        Middleware["Security & Middleware<br/>Helmet / CORS / Rate Limiting / Morgan"]

        subgraph Modules["Application Modules"]
            Auth["Authentication"]
            Villages["Villages"]
            Info["Village Information"]
            Geography["Geography"]
            Weather["Weather"]
            Geocode["Geocoding"]
            Children["Village Resources"]
        end
    end

    Prisma["Prisma ORM"]
    DB[("PostgreSQL Database")]

    Nominatim["Nominatim Geocoding API"]
    OpenMeteo["Open-Meteo Weather API"]

    Client --> Middleware
    Middleware --> Auth
    Middleware --> Villages
    Middleware --> Info
    Middleware --> Geography
    Middleware --> Weather
    Middleware --> Geocode
    Middleware --> Children

    Auth --> Prisma
    Villages --> Prisma
    Info --> Prisma
    Geography --> Prisma
    Weather --> Prisma
    Children --> Prisma

    Geocode --> Nominatim
    Weather --> OpenMeteo

    Prisma --> DB
```
