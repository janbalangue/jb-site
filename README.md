# jb-site

Personal website built with Spring Boot + Thymeleaf, designed as a clean, fast, editorial-style home for my work in software, writing, and music.

This site powers my landing page, project highlights, and contact info, server-rendered with zero frontend frameworks.

## 🌐 Live Site

🌎 **https://jb-site.dev**  
(Primary domain via Cloudflare)

🚀 https://jb-site.fly.dev  
(Fly.io deployment URL)

Deployed on Fly.io using Docker. Server-rendered with Spring Boot 4.x + Thymeleaf.

## ✨ Features

* Spring Boot 4 + Thymeleaf server-rendered pages
* GraalVM native image build for fast cold starts
* Editorial UI in light and dark themes, with custom CSS (no frameworks)
* Dark mode follows the system setting; a toggle in the nav overrides it and is remembered
* Single-page layout: Music, Writing, Software, Elsewhere, and Contact sections
* Hero drawn as the strings of a piano on canvas: they play in on load and ring when the pointer or a finger crosses them
* Section rules that sway with the scroll
* Responsive from phone to desktop, with 44px touch targets on touch screens
* Motion is switched off for visitors who ask for reduced motion
* Back-to-top link with smooth scrolling
* Modular fragment-based layout for easy iteration
* YouTube video embeds for recent piano releases
* Actuator health checks for production readiness

## 🧱 Tech Stack

* **Backend**: Spring Boot 4, Java
* **Templating**: Thymeleaf
* **Frontend**: Vanilla HTML, CSS, JavaScript
* **Fonts**: Baskervville, Libre Baskerville, Inter, IBM Plex Mono (Google Fonts)
* **Build**: Maven

## 📁 Project Structure

```css
jb-site/
├── src/
│   ├── main/
│   │   ├── java/
│   │   │   └── io/janbalangue/jbsite
                └── config
                    └── SiteStats.java
                └── web
                    └── GlobalModelAttributes.java
│   │   │           └── PageController.java
│   │   │           └── ColdStartWarmup.java
│   │   └── resources/
            ├── application.properties
│   │       ├── static
│   │       │   ├── styles.css
│   │       │   ├── jay.js
│   │       │   └── images/
│   │       │       ├── piano-hands.png
│   │       │       ├── piano-hands-960.webp
│   │       │       └── piano-hands-1752.webp
│   │       └── templates/
│   │           ├── layout.html
│   │           ├── index.html
│   │           └── fragments/
│   │               ├── music.html
│   │               ├── writing.html
│   │               └── software.html
│   └── test/
├── pom.xml
└── README.md
```

## 🚀 Running Locally

### Prerequisites

* Java 25+
* Maven 3.9+

Run the app:
`mvn spring-boot:run`


Then open:

http://localhost:8080

## Actuator Endpoints

This application exposes minimal Spring Boot Actuator endpoints for production readiness.

Base path:

```txt
/actuator
```

Exposed endpoints:

```txt
GET /actuator/health
GET /actuator/health/liveness
GET /actuator/health/readiness
```

Only the `health` endpoint is exposed over HTTP.
Liveness and readiness probes are enabled for Fly.io deployment health checks.

## 🧩 Notable UI Patterns 

### Section Fragments

The Music, Writing, and Software sections each live in their own fragment and are composed into the home page:

```html
<th:block th:replace="~{fragments/music}"/>
```

Each one is also served standalone at `/fragments/music`, `/fragments/writing`, and `/fragments/software`.

### Layout Composition

All pages render inside a shared Thymeleaf layout:

```html
<html th:replace="~{layout :: layout(~{::content})}">
```

This keeps global styles, scripts, and navigation consistent.

### Themes

Colors are CSS custom properties in `styles.css`. The dark values apply under `prefers-color-scheme: dark` and again under `:root[data-theme="dark"]`, which the nav toggle sets. A small inline script in `layout.html` restores a saved choice before the first paint, so the page never flashes the wrong theme.

### Strings

`jay.js` models each string as a plucked string (a sum of decaying harmonics) and draws it on canvas. The hero has one string per piano key at full width. Any element marked `data-string` gets its top border redrawn as a single string. Without JavaScript the hero falls back to a still CSS drawing and the rules stay plain borders.

## 🎵 Content Areas

* **Music**: YouTube video embeds plus SoundCloud, YouTube, Spotify, and Apple Music links
* **Writing**: Substack blog and published novels
* **Software**: Web applications and the Async Bulkhead open-source libraries
* **Elsewhere**: Profile and channel links
* **Contact**: Location, email, and phone

🎯 Design Goals

* Minimal dependencies
* Fast page loads
* Readable, calm, editorial UI
* Server-side rendering first
* Progressive enhancement instead of heavy JS

## 📬 Contact information

> 🏠 Chula Vista, CA

> 📧 jan.a.balangue@gmail.com

> 📞 (858) 775-5831

## 📄 License

Personal project.
All rights reserved unless otherwise stated.
