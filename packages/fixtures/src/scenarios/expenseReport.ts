import { A2UI_PROTOCOL_VERSION, DEFAULT_CATALOG_ID } from '@speakui/core';
import type { FixtureScenario } from '../types.js';

export const expenseReportFixture: FixtureScenario = {
  id: 'expense-report',
  title: 'Q4 Expense Approval Workflow',
  description:
    'Multi-item expense approval workflow showcasing v1.0 single-message createSurface instantiation, category selectors, policy-validated amount inputs via @checks, and manager sign-off.',
  protocolVersion: A2UI_PROTOCOL_VERSION,
  tags: ['single-message', 'forms', 'checks', 'validation', 'action'],
  frames: [
    {
      kind: 'textChunk',
      id: 'exp-intro',
      role: 'assistant',
      text: 'Review **Expense Report #EXP-2041** below. Policy checks verify decimal currency format before approval.',
      delayMs: 140,
    },
    {
      kind: 'agentMessage',
      id: 'exp-single-message-create',
      delayMs: 200,
      message: {
        version: '1.0',
        createSurface: {
          surfaceId: 'expense-approval',
          catalogId: DEFAULT_CATALOG_ID,
          sendDataModel: true,
          dataModel: {
            report: {
              id: 'EXP-2041',
              employee: 'Maya Lin',
              category: 'Travel',
              amount: '380.00',
              approved: false,
              status: 'pending_review',
              receiptUrl: 'https://example.com/receipts/exp-2041.pdf',
              lineItems: [
                { title: 'Rail ticket — Montreal', cost: '165.00' },
                { title: 'Client dinner', cost: '215.00' },
              ],
            },
          },
          components: [
            {
              id: 'root',
              component: 'Column',
              children: ['expense-card', 'line-items-list', 'approval-controls'],
            },
            {
              id: 'expense-card',
              component: 'Card',
              child: 'expense-summary-col',
            },
            {
              id: 'expense-summary-col',
              component: 'Column',
              children: ['expense-heading', 'receipt-link'],
            },
            {
              id: 'expense-heading',
              component: 'Text',
              variant: 'h2',
              text: {
                '@call': 'formatString',
                args: {
                  value: 'Report ${/report/id} — ${/report/employee} ($${/report/amount})',
                },
              },
              '@accessibility': {
                label: 'Expense report header',
                live: 'polite',
              },
            },
            {
              id: 'receipt-link',
              component: 'Link',
              label: 'Inspect PDF receipt',
              url: 'https://example.com/receipts/exp-2041.pdf',
            },
            {
              id: 'line-items-list',
              component: 'List',
              children: {
                componentId: 'line-item-row',
                path: '/report/lineItems',
              },
            },
            {
              id: 'line-item-row',
              component: 'Text',
              text: {
                '@call': 'formatString',
                args: {
                  value: 'Line item #${@index(offset: 1)}',
                },
              },
            },
            {
              id: 'approval-controls',
              component: 'Column',
              children: ['category-select', 'amount-input', 'policy-ack-checkbox', 'approve-btn'],
            },
            {
              id: 'category-select',
              component: 'ChoicePicker',
              label: 'Expense Category',
              options: ['Travel', 'Travel & Lodging', 'Meals', 'Software'],
              value: { '@path': '/report/category' },
              '@accessibility': {
                label: 'Expense category selector',
              },
            },
            {
              id: 'amount-input',
              component: 'TextField',
              label: 'Reimbursement Amount (USD)',
              value: { '@path': '/report/amount' },
              '@accessibility': {
                label: 'Reimbursement amount in USD',
                description: 'Must be formatted as dollars and cents up to $9,999.99',
              },
              '@checks': [
                {
                  condition: {
                    '@call': 'regex',
                    args: {
                      value: { '@path': '/report/amount' },
                      pattern: '^(?:0|[1-9]\\d{0,3})\\.\\d{2}$',
                    },
                  },
                  message: 'Amount must match policy format (e.g. 425.50, max 9999.99).',
                },
              ],
            },
            {
              id: 'policy-ack-checkbox',
              component: 'CheckBox',
              label: 'I confirm receipts match company travel policy',
              value: { '@path': '/report/approved' },
              '@accessibility': {
                label: 'Policy attestation checkbox',
              },
            },
            {
              id: 'approve-btn',
              component: 'Button',
              label: 'Approve Expense Report',
              action: {
                name: 'approve_expenses',
                context: {
                  reportId: { '@path': '/report/id' },
                  category: { '@path': '/report/category' },
                  amount: { '@path': '/report/amount' },
                  approved: { '@path': '/report/approved' },
                },
              },
              '@accessibility': {
                label: 'Approve expense report EXP-2041',
              },
              '@checks': [
                {
                  condition: {
                    '@call': 'regex',
                    args: {
                      value: { '@path': '/report/amount' },
                      pattern: '^(?:0|[1-9]\\d{0,3})\\.\\d{2}$',
                    },
                  },
                  message: 'Fix amount formatting before approving.',
                },
                {
                  condition: { '@path': '/report/approved' },
                  message: 'Manager must check policy attestation before approval.',
                },
              ],
            },
          ],
        },
      },
    },
    {
      kind: 'localDataUpdate',
      id: 'exp-select-category',
      surfaceId: 'expense-approval',
      path: '/report/category',
      value: 'Travel & Lodging',
      label: 'Manager selects category Travel & Lodging',
      delayMs: 220,
    },
    {
      kind: 'localDataUpdate',
      id: 'exp-update-amount',
      surfaceId: 'expense-approval',
      path: '/report/amount',
      value: '425.50',
      label: 'Manager updates reimbursement amount to $425.50',
      delayMs: 220,
    },
    {
      kind: 'localDataUpdate',
      id: 'exp-attest-policy',
      surfaceId: 'expense-approval',
      path: '/report/approved',
      value: true,
      label: 'Manager checks policy attestation',
      delayMs: 180,
    },
    {
      kind: 'clientAction',
      id: 'exp-approve-action',
      delayMs: 240,
      action: {
        version: '1.0',
        action: {
          surfaceId: 'expense-approval',
          sourceComponentId: 'approve-btn',
          name: 'approve_expenses',
          context: {
            reportId: 'EXP-2041',
            category: 'Travel & Lodging',
            amount: '425.50',
            approved: true,
          },
          timestamp: '2026-12-03T17:46:00Z',
          userMessage: 'Approve expense report EXP-2041 for $425.50',
        },
      },
    },
    {
      kind: 'agentMessage',
      id: 'exp-mark-approved',
      delayMs: 140,
      message: {
        version: '1.0',
        updateDataModel: {
          surfaceId: 'expense-approval',
          path: '/report/status',
          value: 'approved',
        },
      },
    },
    {
      kind: 'textChunk',
      id: 'exp-approved-note',
      role: 'assistant',
      text: 'Expense Report **#EXP-2041** has been approved for **$425.50** (`Travel & Lodging`).',
      delayMs: 140,
    },
  ],
  branches: [
    {
      id: 'approval-receipt-banner',
      description: 'Adds a confirmation banner when approve_expenses action is dispatched.',
      when: {
        surfaceId: 'expense-approval',
        actionName: 'approve_expenses',
      },
      frames: [
        {
          kind: 'agentMessage',
          id: 'branch-exp-banner',
          message: {
            version: '1.0',
            updateComponents: {
              surfaceId: 'expense-approval',
              components: [
                {
                  id: 'approval-banner',
                  component: 'Text',
                  text: 'Status: Approved by Finance Manager.',
                  '@accessibility': {
                    label: 'Approval confirmation',
                    live: 'polite',
                  },
                },
                {
                  id: 'root',
                  component: 'Column',
                  children: ['approval-banner', 'expense-card', 'line-items-list'],
                },
              ],
            },
          },
        },
      ],
    },
  ],
};
