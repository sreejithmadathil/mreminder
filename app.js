// --- PWA Setup and Navigation ---

// Register the Service Worker
if ('serviceWorker' in navigator) {
    window.addEventListener('load', () => {
        // NOTE: If using the Python http.server, ensure your sw.js file is in the root directory.
        navigator.serviceWorker.register('/sw.js')
            .then(registration => {
                console.log('SW registered:', registration);
            })
            .catch(error => {
                console.log('SW registration failed:', error);
            });
    });
}

// Simple View Controller
document.querySelectorAll('.nav-link').forEach(link => {
    link.addEventListener('click', (e) => {
        e.preventDefault();
        
        // Update active link style
        document.querySelectorAll('.nav-link').forEach(l => l.classList.remove('active'));
        e.target.classList.add('active');

        // Show the corresponding view
        document.querySelectorAll('.view').forEach(view => view.classList.remove('active'));
        const targetViewId = e.target.getAttribute('data-view');
        document.getElementById(targetViewId).classList.add('active');

        // Logic specific to views
        if (targetViewId === 'alerts') {
            loadAlerts();
        } else if (targetViewId === 'search-data') {
            loadAllData();
        }
    });
});

// --- Data Handling (Using Local Storage) ---

const STORAGE_KEY = 'payment_reminders';

// Load data from Local Storage
function loadPayments() {
    const data = localStorage.getItem(STORAGE_KEY);
    return data ? JSON.parse(data) : [];
}

// Save data to Local Storage
function savePayments(payments) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(payments));
}

// --- Form Submission (Create and Update) ---

document.getElementById('payment-form').addEventListener('submit', function(e) {
    e.preventDefault();

    // WARNING: Replace alert() with a modal/message box for production use.
    const showMessage = (msg) => console.log(msg); 

    const paymentIdInput = document.getElementById('payment-id');
    const isEditing = paymentIdInput.value !== '';
    let payments = loadPayments();
    
    // 1. Gather Data
    const formData = {
        item: document.getElementById('item').value,
        amount: parseFloat(document.getElementById('amount').value),
        nature: document.getElementById('recurring-nature').value,
        interval: parseInt(document.getElementById('recurring-no').value, 10),
        description: document.getElementById('description').value,
        lastPaid: document.getElementById('last-paid-date').value,
        remarks: document.getElementById('remarks').value,
    };

    if (isEditing) {
        // 2. Update Existing Payment
        const idToUpdate = parseInt(paymentIdInput.value, 10);
        payments = payments.map(p => {
            if (p.id === idToUpdate) {
                // Ensure ID is passed as a number, not a string
                return { ...p, id: idToUpdate, ...formData }; 
            }
            return p;
        });
        showMessage('Payment updated successfully!');
        
        // Reset the form to "Save New" state
        document.querySelector('#payment-form button[type="submit"]').textContent = 'Save Payment';
        paymentIdInput.value = '';

    } else {
        // 3. Add New Payment
        const newPayment = {
            id: Date.now(), // Simple unique ID
            ...formData
        };
        payments.push(newPayment);
        showMessage('Payment saved successfully!');
    }

    savePayments(payments);
    this.reset(); 
    loadAllData(); // Refresh table
    loadAlerts();  // Refresh home page alerts
});


// --- Date Calculation (CRITICAL FIX) ---

function getNextDueDate(payment) {
    // FIX: Append 'T00:00:00' to the date string to force JavaScript to parse the date 
    // using the local timezone's start-of-day, preventing the -1 day shift issue.
    let lastPaid = new Date(payment.lastPaid + 'T00:00:00'); 
    let nextDueDate = new Date(lastPaid);
    const interval = payment.interval || 1; 

    if (payment.nature === 'Day') {
        nextDueDate.setDate(lastPaid.getDate() + interval);
    } else if (payment.nature === 'Week') {
        nextDueDate.setDate(lastPaid.getDate() + (interval * 7));
    } else if (payment.nature === 'Month') {
        // setMonth handles overflow automatically (e.g., month 12 becomes Jan next year)
        nextDueDate.setMonth(lastPaid.getMonth() + interval);
    } else if (payment.nature === 'Year') {
        nextDueDate.setFullYear(lastPaid.getFullYear() + interval);
    }
    
    // Ensure the calculated date also has its time components zeroed out for clean comparison
    nextDueDate.setHours(0, 0, 0, 0); 
    
    return nextDueDate;
}


// --- Alert Logic (CRITICAL FIX - Including Past Due) ---

function loadAlerts() {
    const payments = loadPayments();
    const today = new Date();
    today.setHours(0, 0, 0, 0); // Start of today

    const sevenDaysFromNow = new Date(today);
    sevenDaysFromNow.setDate(today.getDate() + 7);

    const todayList = document.getElementById('today-list');
    const weekList = document.getElementById('week-list');
    todayList.innerHTML = '';
    weekList.innerHTML = '';

    payments.forEach(payment => {
        const dueDate = getNextDueDate(payment); 
        
        let isPastDue = dueDate < today;
        // Check if due today or pending in the next 6 days (7-day window total)
        let isDueTodayOrPending = dueDate >= today && dueDate < sevenDaysFromNow; 
        
        if (isPastDue || isDueTodayOrPending) {
            const listItem = document.createElement('li');
            
            // Highlight past due items
            let statusPrefix = '';
            if (isPastDue) {
                statusPrefix = '🔴 PAST DUE: ';
                listItem.classList.add('past-due'); // Use CSS to style this class
            } else if (dueDate.toDateString() === today.toDateString()) {
                statusPrefix = '🟡 DUE TODAY: ';
                listItem.classList.add('due-today');
            } else {
                statusPrefix = '⏳ PENDING: ';
            }
            
            listItem.textContent = `${statusPrefix} ${payment.item} - ₹${payment.amount.toFixed(2)} on ${dueDate.toLocaleDateString()}`;

            // Grouping for display
            if (isPastDue || dueDate.toDateString() === today.toDateString()) {
                // Past due items and items due today go in the primary list
                todayList.appendChild(listItem);
            } else {
                // Pending items go in the weekly list
                weekList.appendChild(listItem);
            }
        }
    });

    if (todayList.children.length === 0) {
        todayList.innerHTML = '<li class="text-green-500">No payments past due or due today. 🎉</li>';
    }
    if (weekList.children.length === 0) {
        weekList.innerHTML = '<li class="text-gray-500">No payments due this week (excluding today).</li>';
    }
}


// --- Edit and Delete Functionality ---

function editPayment(id) {
    const payments = loadPayments();
    // Use parseInt() for safety, though the call in loadAllData should pass a number.
    const paymentToEdit = payments.find(p => p.id === parseInt(id)); 

    if (!paymentToEdit) {
        // Use console.error instead of alert
        console.error('Payment not found for ID:', id); 
        return;
    }
    
    // 1. Change View and Update Sidebar (to the 'Add Payment' screen)
    document.querySelectorAll('.view').forEach(view => view.classList.remove('active'));
    document.getElementById('add-payment').classList.add('active');
    
    document.querySelectorAll('.nav-link').forEach(l => l.classList.remove('active'));
    document.querySelector('.nav-link[data-view="add-payment"]').classList.add('active');

    // 2. Populate Form Fields
    document.getElementById('payment-id').value = id;
    document.getElementById('item').value = paymentToEdit.item;
    document.getElementById('amount').value = paymentToEdit.amount;
    document.getElementById('recurring-nature').value = paymentToEdit.nature;
    document.getElementById('recurring-no').value = paymentToEdit.interval;
    document.getElementById('description').value = paymentToEdit.description;
    document.getElementById('last-paid-date').value = paymentToEdit.lastPaid;
    document.getElementById('remarks').value = paymentToEdit.remarks;

    // 3. Change Button Text to reflect "Update" mode
    document.querySelector('#payment-form button[type="submit"]').textContent = 'Update Payment';
}

function deletePayment(id) {
    // Custom confirmation logic needed here instead of window.confirm
    // For now, we'll use a console log since alert/confirm are blocked.
    const userConfirmed = confirm('Are you sure you want to delete this payment reminder?');

    if (userConfirmed) {
        let payments = loadPayments();
        
        // Filter out the payment with the matching ID
        payments = payments.filter(p => p.id !== parseInt(id));
        
        savePayments(payments);
        
        // Reload the current view data and alerts
        const currentSearchTerm = document.getElementById('data-search') ? document.getElementById('data-search').value : '';
        loadAllData(currentSearchTerm); 
        loadAlerts(); 
        console.log('Payment reminder deleted.');
    }
}


// --- Search & All Data Logic (RESPONSIVE FIX APPLIED) ---

function loadAllData(searchTerm = '') {
    const payments = loadPayments();
    // Assuming 'data-table' is the container where the table structure is placed.
    const tableContainer = document.getElementById('data-table');
    
    if (!tableContainer) return; 

    const filteredPayments = payments.filter(p => {
        const lowerSearchTerm = searchTerm.toLowerCase();
        return p.item.toLowerCase().includes(lowerSearchTerm) ||
               p.description.toLowerCase().includes(lowerSearchTerm) ||
               p.remarks.toLowerCase().includes(lowerSearchTerm);
    });

    // START of Responsive Wrapper and Table Generation
    
    // Use innerHTML of the container to set up the responsive wrapper
    tableContainer.innerHTML = `
        <!-- Responsive Wrapper: Allows horizontal scrolling on small screens -->
        <div class="overflow-x-auto rounded-lg shadow-lg">
            <table class="w-full min-w-max divide-y divide-gray-200">
                <thead>
                    <tr class="bg-gray-700 text-white">
                        <th class="p-3 text-left w-1/6">Item</th>
                        <th class="p-3 text-left w-1/12">Amount</th>
                        <th class="p-3 text-left w-1/6">Next Due Date</th>
                        <th class="p-3 text-left w-1/12">Recurring</th>
                        <th class="p-3 text-left w-3/12">Description</th>
                        <th class="p-3 text-left w-2/12">Actions</th>
                    </tr>
                </thead>
                <tbody id="data-table-body">
                </tbody>
            </table>
        </div>
    `;

    // END of Responsive Wrapper and Table Generation

    // Now, populate the newly created tbody
    const tbody = document.getElementById('data-table-body');
    if (!tbody) return; 

    filteredPayments.forEach((payment, index) => {
        const row = tbody.insertRow();
        row.classList.add(index % 2 === 0 ? 'bg-gray-100' : 'bg-white', 'hover:bg-gray-200', 'transition', 'duration-150');
        
        const dueDate = getNextDueDate(payment).toLocaleDateString();
        
        row.innerHTML = `
            <td class="p-3">${payment.item}</td>
            <td class="p-3">₹${payment.amount.toFixed(2)}</td>
            <td class="p-3">${dueDate}</td>
            <td class="p-3">${payment.interval} ${payment.nature}</td>
            <td class="p-3">${payment.description}</td>
            <td class="p-3 space-x-2">
                <button class="bg-blue-500 hover:bg-blue-700 text-white font-bold py-1 px-2 rounded-lg text-sm transition" onclick="editPayment(${payment.id})">Edit</button>
                <button class="bg-red-500 hover:bg-red-700 text-white font-bold py-1 px-2 rounded-lg text-sm transition" onclick="deletePayment(${payment.id})">Delete</button>
            </td>
        `;
    });
}

// Attach Search functionality
document.getElementById('data-search').addEventListener('input', (e) => {
    loadAllData(e.target.value);
});


// Initial load of the alerts when the app starts
window.addEventListener('load', loadAlerts);