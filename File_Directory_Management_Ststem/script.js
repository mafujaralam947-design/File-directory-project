
/* ==========================================
   FILE DIRECTORY MANAGEMENT SYSTEM
   localStorage + IndexedDB
========================================== */

const STORAGE_KEY = "fileDirectoryData";

const DB_NAME = "FileDirectoryDB";
const DB_STORE = "uploadedFiles";

/* ==========================================
   DOM ELEMENTS
========================================== */

const folderTree = document.getElementById("folderTree");
const fileGrid = document.getElementById("fileGrid");
const emptyState = document.getElementById("emptyState");

const currentFolderName = document.getElementById("currentFolderName");
const breadcrumb = document.getElementById("breadcrumb");
const itemCount = document.getElementById("itemCount");

const detailsContent = document.getElementById("detailsContent");

const newFolderBtn = document.getElementById("newFolderBtn");
const newFileBtn = document.getElementById("newFileBtn");
const uploadFileBtn = document.getElementById("uploadFileBtn");
const fileUploadInput = document.getElementById("fileUploadInput");

const renameBtn = document.getElementById("renameBtn");
const deleteBtn = document.getElementById("deleteBtn");

const searchInput = document.getElementById("searchInput");

const modalOverlay = document.getElementById("modalOverlay");
const modalTitle = document.getElementById("modalTitle");
const modalDescription = document.getElementById("modalDescription");
const modalInput = document.getElementById("modalInput");

const confirmModalBtn = document.getElementById("confirmModalBtn");
const cancelModalBtn = document.getElementById("cancelModalBtn");

const editorSection = document.getElementById("editorSection");
const editorFileName = document.getElementById("editorFileName");
const fileEditor = document.getElementById("fileEditor");
const closeEditorBtn = document.getElementById("closeEditorBtn");
const downloadBtn = document.getElementById("downloadBtn");
const saveStatus = document.getElementById("saveStatus");

const toast = document.getElementById("toast");


/* ==========================================
   APPLICATION STATE
========================================== */

let currentFolderId = "root";
let selectedId = null;
let editorFileId = null;

let modalAction = null;
let toastTimer = null;
let activePreviewUrl = null;

const expandedFolders = new Set(["root"]);


/* ==========================================
   UNIQUE ID
========================================== */

function createId() {
    if (window.crypto && crypto.randomUUID) {
        return crypto.randomUUID();
    }

    return Date.now().toString(36) +
        Math.random().toString(36).slice(2);
}


/* ==========================================
   DEFAULT DIRECTORY
========================================== */

function createDefaultData() {
    return {
        id: "root",
        name: "My Computer",
        type: "folder",
        createdAt: new Date().toISOString(),
        children: []
    };
}


/* ==========================================
   LOCAL STORAGE
========================================== */

function loadData() {
    try {
        const savedData = localStorage.getItem(STORAGE_KEY);

        if (savedData) {
            const parsedData = JSON.parse(savedData);

            if (
                parsedData &&
                parsedData.type === "folder" &&
                Array.isArray(parsedData.children)
            ) {
                return parsedData;
            }
        }
    } catch (error) {
        console.error("Unable to load directory:", error);
    }

    return createDefaultData();
}

let root = loadData();


function saveData() {
    try {
        localStorage.setItem(
            STORAGE_KEY,
            JSON.stringify(root)
        );
    } catch (error) {
        console.error("Storage error:", error);

        showToast(
            "Unable to save directory. Browser storage may be full."
        );
    }
}


/* ==========================================
   INDEXEDDB
   Stores actual uploaded files
========================================== */

function openFileDB() {
    return new Promise((resolve, reject) => {
        if (!window.indexedDB) {
            reject(new Error("IndexedDB is not supported."));
            return;
        }

        const request = indexedDB.open(DB_NAME, 1);

        request.onupgradeneeded = event => {
            const db = event.target.result;

            if (!db.objectStoreNames.contains(DB_STORE)) {
                db.createObjectStore(DB_STORE);
            }
        };

        request.onsuccess = () => {
            resolve(request.result);
        };

        request.onerror = () => {
            reject(request.error);
        };
    });
}


async function saveBinaryFile(id, file) {
    const db = await openFileDB();

    return new Promise((resolve, reject) => {
        const transaction = db.transaction(
            DB_STORE,
            "readwrite"
        );

        transaction.objectStore(DB_STORE).put(file, id);

        transaction.oncomplete = () => {
            db.close();
            resolve();
        };

        transaction.onerror = () => {
            const error = transaction.error;
            db.close();
            reject(error);
        };

        transaction.onabort = () => {
            const error = transaction.error;
            db.close();
            reject(error || new Error("File storage was aborted."));
        };
    });
}


async function getBinaryFile(id) {
    const db = await openFileDB();

    return new Promise((resolve, reject) => {
        const transaction = db.transaction(
            DB_STORE,
            "readonly"
        );

        const request = transaction.objectStore(DB_STORE).get(id);

        request.onsuccess = () => {
            const result = request.result;
            db.close();
            resolve(result);
        };

        request.onerror = () => {
            const error = request.error;
            db.close();
            reject(error);
        };
    });
}


async function deleteBinaryFile(id) {
    const db = await openFileDB();

    return new Promise((resolve, reject) => {
        const transaction = db.transaction(
            DB_STORE,
            "readwrite"
        );

        transaction.objectStore(DB_STORE).delete(id);

        transaction.oncomplete = () => {
            db.close();
            resolve();
        };

        transaction.onerror = () => {
            const error = transaction.error;
            db.close();
            reject(error);
        };

        transaction.onabort = () => {
            const error = transaction.error;
            db.close();
            reject(error || new Error("File deletion was aborted."));
        };
    });
}


/* ==========================================
   FIND NODE
========================================== */

function findNode(id, node = root) {
    if (!id || !node) {
        return null;
    }

    if (node.id === id) {
        return node;
    }

    if (node.type === "folder") {
        for (const child of node.children) {
            const result = findNode(id, child);

            if (result) {
                return result;
            }
        }
    }

    return null;
}


/* ==========================================
   FIND PARENT
========================================== */

function findParent(id, node = root) {
    if (node.type !== "folder") {
        return null;
    }

    for (const child of node.children) {
        if (child.id === id) {
            return node;
        }

        const result = findParent(id, child);

        if (result) {
            return result;
        }
    }

    return null;
}


/* ==========================================
   GET PATH
========================================== */

function getPath(id, node = root, path = []) {
    const currentPath = [...path, node.name];

    if (node.id === id) {
        return currentPath;
    }

    if (node.type === "folder") {
        for (const child of node.children) {
            const result = getPath(
                id,
                child,
                currentPath
            );

            if (result) {
                return result;
            }
        }
    }

    return null;
}


/* ==========================================
   TOAST MESSAGE
========================================== */

function showToast(message) {
    toast.textContent = message;
    toast.classList.add("show");

    clearTimeout(toastTimer);

    toastTimer = setTimeout(() => {
        toast.classList.remove("show");
    }, 2500);
}


/* ==========================================
   ESCAPE HTML
========================================== */

function escapeHTML(value) {
    return String(value).replace(/[&<>"']/g, character => {
        const entities = {
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#39;"
        };

        return entities[character];
    });
}


/* ==========================================
   FORMAT FILE SIZE
========================================== */

function formatFileSize(bytes) {
    if (!bytes || bytes < 0) {
        return "0 bytes";
    }

    if (bytes < 1024) {
        return bytes + " bytes";
    }

    if (bytes < 1024 * 1024) {
        return (bytes / 1024).toFixed(2) + " KB";
    }

    if (bytes < 1024 * 1024 * 1024) {
        return (bytes / (1024 * 1024)).toFixed(2) + " MB";
    }

    return (bytes / (1024 * 1024 * 1024)).toFixed(2) + " GB";
}


/* ==========================================
   CLEAN UP IMAGE PREVIEW
========================================== */

function clearImagePreview() {
    if (activePreviewUrl) {
        URL.revokeObjectURL(activePreviewUrl);
        activePreviewUrl = null;
    }
}


/* ==========================================
   RENDER EVERYTHING
========================================== */

function render() {
    renderTree();
    renderFiles();
    renderDetails();
    updateButtons();
}


/* ==========================================
   RENDER DIRECTORY TREE
========================================== */

function renderTree() {
    folderTree.innerHTML = "";

    folderTree.appendChild(
        createTreeElement(root)
    );
}


function createTreeElement(folder) {
    const wrapper = document.createElement("div");
    wrapper.className = "tree-item";

    const row = document.createElement("div");
    row.className = "tree-row";
    row.tabIndex = 0;

    if (folder.id === currentFolderId) {
        row.classList.add("active");
    }

    const isExpanded = expandedFolders.has(folder.id);

    const toggle = document.createElement("span");
    toggle.className = "tree-toggle";

    toggle.textContent = folder.children.length
        ? (isExpanded ? "▼" : "▶")
        : "";

    const icon = document.createElement("span");
    icon.textContent = isExpanded ? "📂" : "📁";

    const label = document.createElement("span");
    label.className = "tree-label";
    label.textContent = folder.name;

    row.append(toggle, icon, label);

    function openFolder() {
        currentFolderId = folder.id;
        selectedId = folder.id;

        if (expandedFolders.has(folder.id)) {
            expandedFolders.delete(folder.id);
        } else {
            expandedFolders.add(folder.id);
        }

        closeEditor();
        render();
    }

    row.addEventListener("click", openFolder);

    row.addEventListener("keydown", event => {
        if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            openFolder();
        }
    });

    wrapper.appendChild(row);

    if (isExpanded && folder.children.length > 0) {
        const childrenContainer = document.createElement("div");
        childrenContainer.className = "tree-children";

        folder.children
            .filter(child => child.type === "folder")
            .forEach(child => {
                childrenContainer.appendChild(
                    createTreeElement(child)
                );
            });

        wrapper.appendChild(childrenContainer);
    }

    return wrapper;
}


/* ==========================================
   RENDER CURRENT FOLDER FILES
========================================== */

function getFileIcon(item) {
    if (item.type === "folder") {
        return "📁";
    }

    if (item.fileKind === "binary") {
        const mime = item.mimeType || "";

        if (mime.startsWith("image/")) {
            return "🖼️";
        }

        if (mime === "application/pdf") {
            return "📕";
        }

        if (mime.startsWith("video/")) {
            return "🎬";
        }

        if (mime.startsWith("audio/")) {
            return "🎵";
        }

        return "📎";
    }

    return "📄";
}


function renderFiles() {
    const folder = findNode(currentFolderId);

    if (!folder || folder.type !== "folder") {
        currentFolderId = "root";
        renderFiles();
        return;
    }

    currentFolderName.textContent = folder.name;

    const path = getPath(folder.id);

    breadcrumb.textContent = path
        ? path.join(" / ")
        : "Home";

    let children = [...folder.children];

    const searchTerm = searchInput.value
        .trim()
        .toLowerCase();

    if (searchTerm) {
        children = children.filter(item =>
            item.name.toLowerCase().includes(searchTerm)
        );
    }

    itemCount.textContent =
        children.length +
        (children.length === 1 ? " item" : " items");

    fileGrid.innerHTML = "";

    emptyState.style.display =
        children.length === 0 ? "block" : "none";

    if (searchTerm && children.length === 0) {
        emptyState.querySelector("h3").textContent =
            "No matching items found";

        emptyState.querySelector("p").textContent =
            "Try searching with a different name.";
    } else {
        emptyState.querySelector("h3").textContent =
            "This folder is empty";

        emptyState.querySelector("p").textContent =
            "Create a new folder or file to get started.";
    }

    children.forEach(item => {
        const card = document.createElement("div");

        card.className = "file-card";
        card.tabIndex = 0;

        if (item.id === selectedId) {
            card.classList.add("selected");
        }

        const icon = getFileIcon(item);

        let typeLabel = "Text File";

        if (item.type === "folder") {
            typeLabel = "Folder";
        } else if (item.fileKind === "binary") {
            typeLabel = item.mimeType || "Uploaded File";
        }

        card.innerHTML = `
            <div class="file-icon">${icon}</div>

            <div class="file-name">
                ${escapeHTML(item.name)}
            </div>

            <div class="file-type">
                ${escapeHTML(typeLabel)}
            </div>
        `;

        function selectItem() {
            selectedId = item.id;

            if (item.type === "folder") {
                currentFolderId = item.id;
                expandedFolders.add(item.id);
            }

            closeEditor();
            render();
        }

        card.addEventListener("click", selectItem);

        card.addEventListener("keydown", event => {
            if (event.key === "Enter" || event.key === " ") {
                event.preventDefault();

                if (item.type === "folder") {
                    selectItem();
                } else {
                    openFile(item.id);
                }
            }
        });

        card.addEventListener("dblclick", () => {
            if (item.type === "file") {
                openFile(item.id);
            } else {
                currentFolderId = item.id;
                selectedId = item.id;
                expandedFolders.add(item.id);
                closeEditor();
                render();
            }
        });

        fileGrid.appendChild(card);
    });
}


/* ==========================================
   IMAGE PREVIEW
========================================== */

async function showImagePreview(id) {
    const file = findNode(id);

    if (
        !file ||
        file.type !== "file" ||
        file.fileKind !== "binary" ||
        !file.mimeType ||
        !file.mimeType.startsWith("image/")
    ) {
        return;
    }

    try {
        const blob = await getBinaryFile(id);

        if (!blob || selectedId !== id) {
            return;
        }

        clearImagePreview();

        activePreviewUrl = URL.createObjectURL(blob);

        const img = document.createElement("img");

        img.src = activePreviewUrl;
        img.alt = file.name;
        img.className = "file-preview";

        detailsContent.appendChild(img);

    } catch (error) {
        console.error("Image preview error:", error);

        const message = document.createElement("p");
        message.className = "preview-message";
        message.textContent = "Unable to preview this image.";

        detailsContent.appendChild(message);
    }
}


/* ==========================================
   RENDER DETAILS PANEL
========================================== */

function renderDetails() {
    clearImagePreview();

    const node = findNode(selectedId);

    if (!node) {
        detailsContent.innerHTML = `
            <div class="details-empty">
                <span>📄</span>
                <p>Select a file or folder to view its details.</p>
            </div>
        `;

        return;
    }

    const icon = getFileIcon(node);

    let type = "Text File";

    if (node.type === "folder") {
        type = "Folder";
    } else if (node.fileKind === "binary") {
        type = node.mimeType || "Uploaded File";
    }

    let size = "0 bytes";

    if (node.type === "folder") {
        size = node.children.length + " items";
    } else if (node.fileKind === "binary") {
        size = formatFileSize(node.size || 0);
    } else {
        size = formatFileSize(
            new Blob([node.content || ""]).size
        );
    }

    const created = node.createdAt
        ? new Date(node.createdAt).toLocaleString()
        : "Unknown";

    detailsContent.innerHTML = `
        <div class="detail-icon">${icon}</div>

        <h4 class="detail-name">
            ${escapeHTML(node.name)}
        </h4>

        <div class="detail-row">
            <span>Type</span>
            <span>${escapeHTML(type)}</span>
        </div>

        <div class="detail-row">
            <span>Name</span>
            <span>${escapeHTML(node.name)}</span>
        </div>

        <div class="detail-row">
            <span>Size / Items</span>
            <span>${escapeHTML(size)}</span>
        </div>

        <div class="detail-row">
            <span>Created</span>
            <span>${escapeHTML(created)}</span>
        </div>
    `;

    if (
        node.type === "file" &&
        node.fileKind === "binary" &&
        node.mimeType &&
        node.mimeType.startsWith("image/")
    ) {
        showImagePreview(node.id);
    }

    if (
        node.type === "file" &&
        node.fileKind === "binary" &&
        node.mimeType === "application/pdf"
    ) {
        const message = document.createElement("p");
        message.className = "preview-message";
        message.textContent =
            "PDF file stored successfully. Double-click it to download.";

        detailsContent.appendChild(message);
    }
}


/* ==========================================
   BUTTON STATES
========================================== */

function updateButtons() {
    const node = findNode(selectedId);

    renameBtn.disabled =
        !node || node.id === "root";

    deleteBtn.disabled =
        !node || node.id === "root";

    const folder = findNode(currentFolderId);

    newFolderBtn.disabled =
        !folder || folder.type !== "folder";

    newFileBtn.disabled =
        !folder || folder.type !== "folder";

    uploadFileBtn.disabled =
        !folder || folder.type !== "folder";
}


/* ==========================================
   MODAL
========================================== */

function openModal(title, description, action, value = "") {
    modalTitle.textContent = title;
    modalDescription.textContent = description;
    modalInput.value = value;

    modalAction = action;

    confirmModalBtn.textContent =
        action === "rename" ? "Rename" : "Create";

    modalOverlay.classList.remove("hidden");

    setTimeout(() => {
        modalInput.focus();
    }, 50);
}


function closeModal() {
    modalOverlay.classList.add("hidden");
    modalAction = null;
    modalInput.value = "";
}


/* ==========================================
   CHECK DUPLICATE NAMES
========================================== */

function nameExists(parent, name, exceptId = null) {
    return parent.children.some(child =>
        child.name.toLowerCase() === name.toLowerCase() &&
        child.id !== exceptId
    );
}


/* ==========================================
   CREATE FOLDER BUTTON
========================================== */

newFolderBtn.addEventListener("click", () => {
    openModal(
        "Create New Folder",
        "Enter a name for your folder.",
        "folder"
    );
});


/* ==========================================
   CREATE TEXT FILE BUTTON
========================================== */

newFileBtn.addEventListener("click", () => {
    openModal(
        "Create New File",
        "Enter a name for your text file. Example: notes.txt",
        "file"
    );
});


/* ==========================================
   RENAME BUTTON
========================================== */

renameBtn.addEventListener("click", () => {
    const node = findNode(selectedId);

    if (!node || node.id === "root") {
        return;
    }

    openModal(
        "Rename Item",
        "Enter the new name.",
        "rename",
        node.name
    );
});


/* ==========================================
   RECURSIVE BINARY FILE DELETION
========================================== */

async function deleteStoredFilesRecursively(node) {
    if (
        node.type === "file" &&
        node.fileKind === "binary"
    ) {
        await deleteBinaryFile(node.id);
    }

    if (node.type === "folder") {
        for (const child of node.children) {
            await deleteStoredFilesRecursively(child);
        }
    }
}


/* ==========================================
   DELETE BUTTON
========================================== */

deleteBtn.addEventListener("click", async () => {
    const node = findNode(selectedId);

    if (!node || node.id === "root") {
        return;
    }

    const confirmed = confirm(
        `Are you sure you want to delete "${node.name}"?`
    );

    if (!confirmed) {
        return;
    }

    const parent = findParent(node.id);

    if (!parent) {
        return;
    }

    try {
        await deleteStoredFilesRecursively(node);
    } catch (error) {
        console.error("File deletion error:", error);

        showToast(
            "Could not remove stored file data. Please try again."
        );

        return;
    }

    parent.children = parent.children.filter(
        child => child.id !== node.id
    );

    if (node.id === currentFolderId) {
        currentFolderId = parent.id;
    }

    selectedId = null;

    closeEditor();
    saveData();
    render();

    showToast("Item deleted successfully.");
});


/* ==========================================
   CONFIRM MODAL ACTION
========================================== */

confirmModalBtn.addEventListener("click", () => {
    const name = modalInput.value.trim();

    if (!name) {
        showToast("Please enter a name.");
        modalInput.focus();
        return;
    }

    if (/[\\/]/.test(name)) {
        showToast("Names cannot contain / or \\ characters.");
        return;
    }

    if (modalAction === "rename") {
        renameItem(name);
    } else {
        createItem(name, modalAction);
    }

    closeModal();
});


/* ==========================================
   MODAL KEYBOARD CONTROLS
========================================== */

modalInput.addEventListener("keydown", event => {
    if (event.key === "Enter") {
        confirmModalBtn.click();
    }

    if (event.key === "Escape") {
        closeModal();
    }
});

cancelModalBtn.addEventListener("click", closeModal);

modalOverlay.addEventListener("click", event => {
    if (event.target === modalOverlay) {
        closeModal();
    }
});


/* ==========================================
   CREATE FILE OR FOLDER
========================================== */

function createItem(name, type) {
    const parent = findNode(currentFolderId);

    if (!parent || parent.type !== "folder") {
        showToast("Please select a valid folder.");
        return;
    }

    if (nameExists(parent, name)) {
        showToast("An item with this name already exists.");
        return;
    }

    const newItem = {
        id: createId(),
        name: name,
        type: type,
        createdAt: new Date().toISOString()
    };

    if (type === "folder") {
        newItem.children = [];
        expandedFolders.add(newItem.id);
    } else {
        newItem.content = "";
    }

    parent.children.push(newItem);

    selectedId = newItem.id;

    saveData();
    render();

    showToast(
        type === "folder"
            ? "Folder created successfully."
            : "Text file created successfully."
    );
}


/* ==========================================
   RENAME ITEM
========================================== */

function renameItem(newName) {
    const node = findNode(selectedId);

    if (!node || node.id === "root") {
        return;
    }

    const parent = findParent(node.id);

    if (!parent) {
        return;
    }

    if (nameExists(parent, newName, node.id)) {
        showToast("An item with this name already exists.");
        return;
    }

    node.name = newName;

    if (editorFileId === node.id) {
        editorFileName.textContent = node.name;
    }

    saveData();
    render();

    showToast("Renamed successfully.");
}


/* ==========================================
   UPLOAD REAL FILES
========================================== */

uploadFileBtn.addEventListener("click", () => {
    fileUploadInput.click();
});


fileUploadInput.addEventListener("change", async () => {
    const files = Array.from(fileUploadInput.files);

    if (!files.length) {
        return;
    }

    const parent = findNode(currentFolderId);

    if (!parent || parent.type !== "folder") {
        showToast("Please select a valid folder.");
        fileUploadInput.value = "";
        return;
    }

    uploadFileBtn.disabled = true;

    let uploaded = 0;
    let failed = 0;
    let skipped = 0;

    for (const file of files) {
        if (nameExists(parent, file.name)) {
            skipped++;
            continue;
        }

        const id = createId();

        try {
            await saveBinaryFile(id, file);

            const newFile = {
                id: id,
                name: file.name,
                type: "file",
                fileKind: "binary",
                mimeType: file.type || "application/octet-stream",
                size: file.size,
                createdAt: new Date().toISOString()
            };

            parent.children.push(newFile);
            uploaded++;

        } catch (error) {
            console.error("Upload error:", error);
            failed++;
        }
    }

    if (uploaded > 0) {
        selectedId = null;

        saveData();
        render();
    }

    uploadFileBtn.disabled = false;
    fileUploadInput.value = "";

    const messages = [];

    if (uploaded) {
        messages.push(uploaded + " file(s) uploaded");
    }

    if (skipped) {
        messages.push(skipped + " duplicate file(s) skipped");
    }

    if (failed) {
        messages.push(failed + " file(s) failed");
    }

    showToast(messages.join(" • ") || "No files uploaded.");
});


/* ==========================================
   DOWNLOAD UPLOADED FILE
========================================== */

async function downloadBinaryFile(id) {
    try {
        const file = findNode(id);

        if (!file || file.fileKind !== "binary") {
            showToast("File not found.");
            return;
        }

        const blob = await getBinaryFile(id);

        if (!blob) {
            showToast("Stored file data could not be found.");
            return;
        }

        const url = URL.createObjectURL(blob);

        const link = document.createElement("a");

        link.href = url;
        link.download = file.name;

        document.body.appendChild(link);
        link.click();
        link.remove();

        setTimeout(() => {
            URL.revokeObjectURL(url);
        }, 1000);

        showToast("File downloaded successfully.");

    } catch (error) {
        console.error("Download error:", error);
        showToast("Unable to download file.");
    }
}


/* ==========================================
   SEARCH
========================================== */

searchInput.addEventListener("input", () => {
    renderFiles();
    renderDetails();
});


/* ==========================================
   OPEN FILE
========================================== */

function openFile(id) {
    const file = findNode(id);

    if (!file || file.type !== "file") {
        return;
    }

    selectedId = id;

    if (file.fileKind === "binary") {
        closeEditor();
        render();
        downloadBinaryFile(id);
        return;
    }

    editorFileId = id;

    editorFileName.textContent = file.name;
    fileEditor.value = file.content || "";

    editorSection.classList.remove("hidden");

    saveStatus.textContent =
        "Changes are saved automatically.";

    render();
}


/* ==========================================
   AUTO SAVE TEXT FILE CONTENT
========================================== */

fileEditor.addEventListener("input", () => {
    const file = findNode(editorFileId);

    if (!file || file.type !== "file") {
        return;
    }

    file.content = fileEditor.value;

    saveData();

    saveStatus.textContent = "Saved successfully.";

    renderDetails();
});


/* ==========================================
   CLOSE EDITOR
========================================== */

function closeEditor() {
    editorSection.classList.add("hidden");
    editorFileId = null;
}

closeEditorBtn.addEventListener("click", closeEditor);


/* ==========================================
   DOWNLOAD TEXT FILE
========================================== */

downloadBtn.addEventListener("click", () => {
    const file = findNode(editorFileId);

    if (
        !file ||
        file.type !== "file" ||
        file.fileKind === "binary"
    ) {
        showToast("No text file selected.");
        return;
    }

    const blob = new Blob(
        [file.content || ""],
        { type: "text/plain;charset=utf-8" }
    );

    const url = URL.createObjectURL(blob);

    const link = document.createElement("a");

    link.href = url;
    link.download = file.name;

    document.body.appendChild(link);
    link.click();
    link.remove();

    setTimeout(() => {
        URL.revokeObjectURL(url);
    }, 1000);

    showToast("Text file downloaded successfully.");
});


/* ==========================================
   INITIALIZE APPLICATION
========================================== */

render();

console.log("File Directory Management System started.");
