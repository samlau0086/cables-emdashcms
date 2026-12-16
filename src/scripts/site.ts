const previewPrefix = "/_preview";
const inPreview = location.pathname === previewPrefix || location.pathname.startsWith(`${previewPrefix}/`);
const pageQuery = new URL(location.href).searchParams;
if (!inPreview && document.documentElement.hasAttribute("data-site-static") &&
  (pageQuery.has("_preview") || pageQuery.has("_edit"))) {
  location.replace(`${previewPrefix}${location.pathname}${location.search}${location.hash}`);
}
// 兼容旧产品类目链接；新导航和构建产物使用独立静态路径。
const category = new URL(location.href).searchParams.get("category");
if (location.pathname.replace(/\/$/, "") === "/products" && category) {
  location.replace(`/products/category/${encodeURIComponent(category)}`);
}
if (inPreview) {
  document.querySelectorAll<HTMLAnchorElement>("a[href]").forEach((link) => {
    const url = new URL(link.href);
    if (url.origin !== location.origin || url.pathname.startsWith("/_") ||
      url.pathname.startsWith("/.") || /\.[a-z0-9]+$/i.test(url.pathname) || link.hasAttribute("download")) return;
    link.href = `${previewPrefix}${url.pathname}${url.search}${url.hash}`;
  });
} else if (document.documentElement.hasAttribute("data-site-static")) {
  try {
    if (localStorage.getItem("emdash-editor")) {
      const link = document.createElement("a");
      link.className = "site-preview-link";
      link.textContent = "Preview & edit";
      link.href = `${previewPrefix}${location.pathname}${location.search}`;
      document.body.appendChild(link);
    }
  } catch { /* 浏览器禁用本地存储时仍可直接打开预览地址。 */ }
}

const dialog = document.querySelector<HTMLDialogElement>("#quote-dialog");
document.querySelectorAll<HTMLButtonElement>("[data-quote]").forEach((button) => {
  button.addEventListener("click", () => {
    const field = dialog?.querySelector<HTMLTextAreaElement>("[data-product-field]");
    if (field && button.dataset.product) field.value = `I'd like a quotation for ${button.dataset.product}. `;
    dialog?.showModal();
  });
});
document.querySelector("[data-close-quote]")?.addEventListener("click", () => dialog?.close());
dialog?.addEventListener("click", (event) => {
  const r = dialog.getBoundingClientRect();
  if (event.target === dialog && (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom)) dialog.close();
});
const menuButton = document.querySelector<HTMLButtonElement>(".mobile-toggle");
const menu = document.querySelector<HTMLElement>(".main-nav");
const setMenu = (open: boolean) => {
  menuButton?.setAttribute("aria-expanded", String(open));
  menuButton?.setAttribute("aria-label", open ? "Close navigation" : "Open navigation");
  menu?.classList.toggle("is-open", open);
};
menuButton?.addEventListener("click", () => setMenu(menuButton.getAttribute("aria-expanded") !== "true"));
menu?.querySelectorAll("a").forEach((a) => a.addEventListener("click", () => setMenu(false)));
document.addEventListener("keydown", (event) => { if (event.key === "Escape") setMenu(false); });
document.querySelectorAll<HTMLFormElement>("[data-inquiry]").forEach((form) => {
  form.noValidate = true;
  const validate = () => {
    const fields = [...form.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>("input, textarea")];
    let firstInvalid: HTMLInputElement | HTMLTextAreaElement | undefined;
    fields.forEach((field) => {
      const error = field.parentElement?.querySelector<HTMLElement>(".field-error");
      const valid = field.checkValidity() && (field.type === "checkbox" || !field.required || field.value.trim().length >= (field.tagName === "TEXTAREA" ? 10 : 1));
      field.setAttribute("aria-invalid", String(!valid));
      if (error) {
        error.id = `${field.id}-error`;
        field.setAttribute("aria-describedby", error.id);
        error.textContent = valid ? "" : field.type === "email" ? "Enter a valid email address." : field.tagName === "TEXTAREA" ? "Add at least 10 characters about your cable requirements." : "Please enter your name.";
      }
      if (!valid && !firstInvalid) firstInvalid = field;
    });
    const status = form.querySelector<HTMLElement>(".form-status")!;
    if (firstInvalid) { status.textContent = firstInvalid.type === "checkbox" ? "Please agree to the privacy notice to continue." : "Please check the highlighted fields."; firstInvalid.focus(); return false; }
    const data = new FormData(form);
    const body = `Cable inquiry\n\nName: ${data.get("name")}\nEmail: ${data.get("email")}\nCompany: ${data.get("company") || "-"}\nQuantity: ${data.get("quantity") || "-"}\n\nRequirements:\n${data.get("message")}`;
    return { data, body };
  };
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const validated = validate();
    if (!validated) return;
    const { data } = validated;
    const status = form.querySelector<HTMLElement>(".form-status")!;
    const submit = form.querySelector<HTMLButtonElement>('button[type="submit"]')!;
    submit.disabled = true;
    status.textContent = "Submitting your inquiry...";
    try {
      const response = await fetch(form.dataset.rfqEndpoint!, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: data.get("name"),
          email: data.get("email"),
          company: data.get("company"),
          quantity: data.get("quantity"),
          product: data.get("product"),
          message: data.get("message"),
          consent: data.get("consent") === "on",
          website: data.get("website"),
        }),
      });
      const result = await response.json() as {
        success?: boolean;
        data?: { ok?: boolean };
      };
      if (!response.ok || !result.success || !result.data?.ok) throw new Error("submission failed");
      status.textContent = "Thank you. Your quotation request has been received.";
      form.reset();
    } catch {
      status.textContent = "We couldn't submit your inquiry. Please try again or email hanhuiwang0@gmail.com.";
    } finally {
      submit.disabled = false;
    }
  });
  form.querySelector("[data-inquiry-whatsapp]")?.addEventListener("click", () => {
    const validated = validate();
    if (!validated) return;
    window.open(`https://wa.me/85293290532?text=${encodeURIComponent(validated.body)}`, "_blank", "noopener,noreferrer");
    form.querySelector<HTMLElement>(".form-status")!.textContent = "WhatsApp opens with your inquiry. Review it and tap Send.";
  });
});
const carousel = document.querySelector<HTMLElement>("[data-carousel]");
if (carousel) {
  const slides = [...carousel.querySelectorAll<HTMLElement>("[data-slide]")];
  const dots = [...carousel.querySelectorAll<HTMLButtonElement>("[data-slide-to]")];
  const pause = carousel.querySelector<HTMLButtonElement>("[data-pause]")!;
  let index = 0;
  let playing = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  let timer: ReturnType<typeof setInterval> | undefined;
  const show = (next: number) => {
    index = (next + slides.length) % slides.length;
    slides.forEach((slide, i) => { slide.hidden = i !== index; slide.inert = i !== index; });
    dots.forEach((dot, i) => dot.setAttribute("aria-pressed", String(i === index)));
    const position = carousel.querySelector("[data-slide-position]");
    if (position) position.textContent = `0${index + 1}`;
  };
  const updateTimer = () => {
    clearInterval(timer);
    pause.setAttribute("aria-pressed", String(!playing));
    pause.setAttribute("aria-label", playing ? "Pause slideshow" : "Play slideshow");
    pause.textContent = playing ? "Pause" : "Play";
    if (playing && !document.hidden) timer = setInterval(() => show(index + 1), 6500);
  };
  const manual = (next: number) => { playing = false; show(next); updateTimer(); };
  carousel.querySelector("[data-prev]")?.addEventListener("click", () => manual(index - 1));
  carousel.querySelector("[data-next]")?.addEventListener("click", () => manual(index + 1));
  dots.forEach((dot, i) => dot.addEventListener("click", () => manual(i)));
  pause.addEventListener("click", () => { playing = !playing; updateTimer(); });
  carousel.addEventListener("focusin", () => { playing = false; updateTimer(); });
  document.addEventListener("visibilitychange", updateTimer);
  show(0); updateTimer();
}
document.querySelectorAll<HTMLButtonElement>("[data-gallery-image]").forEach((button, selectedIndex) => {
  button.addEventListener("click", () => {
    document.querySelectorAll<HTMLElement>("[data-gallery-panel]").forEach((panel, index) => {
      panel.hidden = index !== selectedIndex;
    });
    document.querySelectorAll("[data-gallery-image]").forEach((b) => b.setAttribute("aria-pressed", String(b === button)));
  });
});
