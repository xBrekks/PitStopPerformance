/* ============================================================
   PIT STOP PERFORMANCE — main.js Unificado
   Se carga con "defer" en el HTML.
   ============================================================ */

document.addEventListener("DOMContentLoaded", () => {
    "use strict";

    /* ============================================================
       1. SLIDER AUTOMÁTICO (solo index.html)
       ============================================================ */
    const slides = document.querySelectorAll(".slide-image");

    if (slides.length > 0) {
        const btnLeft = document.querySelector(".left-arrow");
        const btnRight = document.querySelector(".right-arrow");
        const seccion = document.querySelector(".slide-section");
        const total = slides.length;
        // En celular cada banner se recorre de izquierda a derecha (ver CSS): necesita más tiempo
        const enCelular = window.matchMedia("(max-width: 1080px)");
        const sinMovimiento = window.matchMedia("(prefers-reduced-motion: reduce)");
        const intervalo = () => (enCelular.matches && !sinMovimiento.matches ? 9000 : 5000);
        let actual = 0;
        let timer = null;

        const irA = (idx) => {
            const saliente = slides[actual];
            // Se queda donde iba mientras se desvanece (si no, brincaría al inicio del recorrido)
            saliente.style.objectPosition = getComputedStyle(saliente).objectPosition;
            saliente.classList.remove("active");
            actual = (idx + total) % total;
            slides[actual].style.objectPosition = "";
            slides[actual].classList.add("active");
        };

        const detener = () => clearInterval(timer);

        const iniciar = () => {
            detener();
            timer = setInterval(() => irA(actual + 1), intervalo());
        };

        if (btnLeft)  btnLeft.addEventListener("click",  () => { irA(actual - 1); iniciar(); });
        if (btnRight) btnRight.addEventListener("click", () => { irA(actual + 1); iniciar(); });

        if (seccion) {
            seccion.addEventListener("mouseenter", detener);
            seccion.addEventListener("mouseleave", iniciar);
        }

        // No gastar CPU con la pestaña en segundo plano
        document.addEventListener("visibilitychange", () => {
            if (document.hidden) detener();
            else iniciar();
        });

        irA(0);
        iniciar();
    }

    /* ============================================================
       2. CONTROL DEL MENÚ MÓVIL (todas las páginas)
       ============================================================ */
    const btnMenu = document.getElementById("btnMenu");
    const btnClose = document.getElementById("btnClose");
    const mobileDrawer = document.getElementById("mobileDrawer");
    const menuOverlay = document.getElementById("menuOverlay");
    const drawerLinks = document.querySelectorAll(".drawer-links a");

    const cerrarMenu = () => {
        if (mobileDrawer) mobileDrawer.classList.remove("open");
        if (menuOverlay) menuOverlay.classList.remove("active");
    };

    if (btnMenu && mobileDrawer) {
        btnMenu.addEventListener("click", () => {
            mobileDrawer.classList.add("open");
            if (menuOverlay) menuOverlay.classList.add("active");
        });
    }

    if (btnClose) btnClose.addEventListener("click", cerrarMenu);
    if (menuOverlay) menuOverlay.addEventListener("click", cerrarMenu);
    drawerLinks.forEach((link) => link.addEventListener("click", cerrarMenu));

    // Cerrar con la tecla Escape
    document.addEventListener("keydown", (e) => {
        if (e.key === "Escape") cerrarMenu();
    });

    /* ============================================================
       3. HISTORIA (solo nosotros.html)
       ============================================================ */
    const sliderHistoria = document.getElementById("timelineSlider");
    const btnAnterior = document.getElementById("btnAnterior");
    const btnSiguiente = document.getElementById("btnSiguiente");
    const imagenHistoria = document.getElementById("imagenHistoria");

    const imagenesHistoria = [
        "img/1995.webp",
        "img/2010.webp",
        "img/2026.webp"
    ];

    if (sliderHistoria && btnAnterior && btnSiguiente && imagenHistoria) {
        const totalPasos = document.querySelectorAll(".timeline-step").length;
        let pasoActual = 0;
        let timeoutImg = null;

        // Precarga las imágenes cuando el navegador está libre (evita parpadeo al cambiar)
        const precargar = () => imagenesHistoria.forEach((src) => { new Image().src = src; });
        if ("requestIdleCallback" in window) requestIdleCallback(precargar);
        else window.addEventListener("load", precargar);

        const actualizarSlider = (inicial) => {
            // 1. Mueve el texto horizontalmente
            sliderHistoria.style.transform = `translateX(-${pasoActual * 100}%)`;

            // 2. Cambia la imagen con desvanecimiento (sin parpadeo en la carga inicial)
            if (!inicial) {
                imagenHistoria.style.opacity = 0;
                clearTimeout(timeoutImg); // evita que se pisen clics rápidos
                timeoutImg = setTimeout(() => {
                    imagenHistoria.src = imagenesHistoria[pasoActual];
                    imagenHistoria.style.opacity = 1;
                }, 300);
            }

            // 3. Apaga/enciende botones
            btnAnterior.disabled = (pasoActual === 0);
            btnSiguiente.disabled = (pasoActual === totalPasos - 1);
        };

        btnSiguiente.addEventListener("click", () => {
            if (pasoActual < totalPasos - 1) {
                pasoActual++;
                actualizarSlider();
            }
        });

        btnAnterior.addEventListener("click", () => {
            if (pasoActual > 0) {
                pasoActual--;
                actualizarSlider();
            }
        });

        actualizarSlider(true);
    }

    /* ============================================================
       5. ORGANIGRAMA (solo nosotros.html): submenú de correo
       - Con mouse: se muestra al pasar el cursor por encima.
       - Con teclado: se muestra al enfocar la tarjeta (Tab).
       - En pantallas táctiles (sin hover): se muestra al tocar.
       ============================================================ */
    const personas = document.querySelectorAll(".persona");

    if (personas.length > 0) {
        const conMouse = window.matchMedia("(hover: hover) and (pointer: fine)");

        const abrir = (persona) => {
            personas.forEach((p) => { if (p !== persona) cerrar(p); });
            persona.classList.add("abierto");
            persona.querySelector(".persona-card").setAttribute("aria-expanded", "true");
        };

        function cerrar(persona) {
            persona.classList.remove("abierto");
            persona.querySelector(".persona-card").setAttribute("aria-expanded", "false");
        }

        personas.forEach((persona) => {
            const tarjeta = persona.querySelector(".persona-card");
            let espera = null;

            // Mouse: abrir al entrar, cerrar al salir (con una pequeña espera)
            persona.addEventListener("mouseenter", () => {
                if (!conMouse.matches) return;
                clearTimeout(espera);
                abrir(persona);
            });
            persona.addEventListener("mouseleave", () => {
                if (!conMouse.matches) return;
                espera = setTimeout(() => cerrar(persona), 150);
            });

            // Teclado: abrir al enfocar con Tab, cerrar al salir del foco
            persona.addEventListener("focusin", () => {
                if (tarjeta.matches(":focus-visible")) abrir(persona);
            });
            persona.addEventListener("focusout", (e) => {
                if (!persona.contains(e.relatedTarget) && !persona.matches(":hover")) cerrar(persona);
            });

            // Táctil: tocar abre/cierra
            tarjeta.addEventListener("click", () => {
                if (conMouse.matches) return;
                if (persona.classList.contains("abierto")) cerrar(persona);
                else abrir(persona);
            });
        });

        // Táctil: cerrar al tocar fuera. Escape cierra en cualquier caso
        document.addEventListener("click", (e) => {
            if (!conMouse.matches && !e.target.closest(".persona")) personas.forEach(cerrar);
        });
        document.addEventListener("keydown", (e) => {
            if (e.key === "Escape") personas.forEach(cerrar);
        });
    }

    /* ============================================================
       4. SCROLLTELLING UNIVERSAL (animaciones al hacer scroll)
       ============================================================ */
    const elementosAnimables = document.querySelectorAll(
        ".animar-arriba, .animar-izquierda, .animar-derecha, .animar-scroll, .animar-scroll-right, .animar-org"
    );

    if ("IntersectionObserver" in window) {
        const pendientes = new Set(elementosAnimables);

        const alEntrar = (entradas, obs) => {
            entradas.forEach((entrada) => {
                if (entrada.isIntersecting) {
                    entrada.target.classList.add("visible");
                    obs.unobserve(entrada.target); // solo la primera vez
                    pendientes.delete(entrada.target);
                }
            });
        };
        // Elementos normales: aparecen cuando se ve el 15 % de ellos
        const observador = new IntersectionObserver(alEntrar, { threshold: 0.15 });
        // Elementos muy altos (el organigrama): en cuanto cualquier parte entra a la pantalla.
        // Con el 15 % de algo tan alto, al recargar viendo solo su parte de abajo se quedaba en blanco.
        const observadorAlto = new IntersectionObserver(alEntrar, { threshold: 0 });
        const observar = (el) => (el.classList.contains("animar-org") ? observadorAlto : observador).observe(el);

        elementosAnimables.forEach(observar);

        // Al recargar a media página el navegador regresa al mismo scroll: lo que quedó ARRIBA
        // de la pantalla se muestra de inmediato y sin animación (si no, quedaría invisible y
        // aparecería "al revés" al subir). Pasa lo mismo si se brinca de golpe con un enlace.
        const mostrarYa = (el) => {
            el.classList.add("sin-animacion", "visible");
            requestAnimationFrame(() => requestAnimationFrame(() => el.classList.remove("sin-animacion")));
        };
        const revisarPasados = () => {
            pendientes.forEach((el) => {
                if (el.getBoundingClientRect().bottom <= 0) {
                    observador.unobserve(el);
                    observadorAlto.unobserve(el);
                    pendientes.delete(el);
                    mostrarYa(el);
                }
            });
            if (!pendientes.size) window.removeEventListener("scroll", alHacerScroll);
        };
        const alHacerScroll = () => revisarPasados(); // son pocos elementos y la lista se vacía pronto
        window.addEventListener("scroll", alHacerScroll, { passive: true });
        window.addEventListener("load", revisarPasados);
        revisarPasados();
    } else {
        elementosAnimables.forEach((el) => el.classList.add("visible"));
    }
});
