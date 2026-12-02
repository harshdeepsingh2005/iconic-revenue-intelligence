-- CreateTable
CREATE TABLE "Property" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "organisationId" TEXT NOT NULL DEFAULT 'org_iconic_spaces',
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "type" TEXT NOT NULL DEFAULT 'Apartment',
    "city" TEXT,
    "bedrooms" INTEGER NOT NULL DEFAULT 1,
    "bathrooms" REAL NOT NULL DEFAULT 1,
    "maxGuests" INTEGER NOT NULL DEFAULT 2,
    "baseRate" REAL NOT NULL DEFAULT 120,
    "weekendRate" REAL,
    "currency" TEXT NOT NULL DEFAULT 'GBP',
    "status" TEXT NOT NULL DEFAULT 'Active',
    "isPublished" BOOLEAN NOT NULL DEFAULT true,
    "beds24Mapped" BOOLEAN NOT NULL DEFAULT false,
    "beds24PropertyId" INTEGER,
    "beds24RoomId" INTEGER,
    "latitude" REAL,
    "longitude" REAL,
    "timezone" TEXT NOT NULL DEFAULT 'Europe/London',
    "coordinateStatus" TEXT NOT NULL DEFAULT 'Missing',
    "pmsUpdatedAt" DATETIME,
    "syncedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "PricingPolicyConfig" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "propertyId" TEXT NOT NULL,
    "minFloorRate" REAL NOT NULL,
    "maxCeilingRate" REAL NOT NULL,
    "maxDailyChangePct" REAL NOT NULL DEFAULT 25,
    "weekendMultiplier" REAL NOT NULL DEFAULT 1.2,
    "roundingStep" INTEGER NOT NULL DEFAULT 1,
    "defaultMinStay" INTEGER NOT NULL DEFAULT 2,
    "autoPublishEnabled" BOOLEAN NOT NULL DEFAULT false,
    "autoApproveMaxChangePct" REAL NOT NULL DEFAULT 10,
    "minConfidenceThreshold" REAL NOT NULL DEFAULT 0.75,
    "excludedDatesJson" TEXT NOT NULL DEFAULT '[]',
    "manualOverridesJson" TEXT NOT NULL DEFAULT '{}',
    "seasonalRulesJson" TEXT NOT NULL DEFAULT '[]',
    "isCalibrated" BOOLEAN NOT NULL DEFAULT false,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "PricingPolicyConfig_propertyId_fkey" FOREIGN KEY ("propertyId") REFERENCES "Property" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Reservation" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "reservationNum" TEXT NOT NULL,
    "propertyId" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "checkInDate" DATETIME NOT NULL,
    "checkOutDate" DATETIME NOT NULL,
    "nights" INTEGER NOT NULL DEFAULT 1,
    "numberOfGuests" INTEGER NOT NULL DEFAULT 1,
    "totalAmount" REAL NOT NULL DEFAULT 0,
    "amountPaid" REAL NOT NULL DEFAULT 0,
    "bookedAt" DATETIME,
    "modifiedAt" DATETIME,
    "cancelledAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "Reservation_propertyId_fkey" FOREIGN KEY ("propertyId") REFERENCES "Property" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "BlockedDate" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "propertyId" TEXT NOT NULL,
    "startDate" DATETIME NOT NULL,
    "endDate" DATETIME NOT NULL,
    "reason" TEXT,
    CONSTRAINT "BlockedDate_propertyId_fkey" FOREIGN KEY ("propertyId") REFERENCES "Property" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "DailyRateSnapshot" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "propertyId" TEXT NOT NULL,
    "stayDate" TEXT NOT NULL,
    "rate" REAL NOT NULL,
    "minStay" INTEGER NOT NULL DEFAULT 1,
    "available" BOOLEAN NOT NULL DEFAULT true,
    "source" TEXT NOT NULL,
    "capturedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "DailyRateSnapshot_propertyId_fkey" FOREIGN KEY ("propertyId") REFERENCES "Property" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "UkBankHoliday" (
    "date" TEXT NOT NULL PRIMARY KEY,
    "title" TEXT NOT NULL,
    "division" TEXT NOT NULL DEFAULT 'england-and-wales'
);

-- CreateTable
CREATE TABLE "PricingRun" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "organisationId" TEXT NOT NULL DEFAULT 'org_iconic_spaces',
    "ruleSetVersion" TEXT NOT NULL,
    "horizonDays" INTEGER NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'Completed',
    "propertyCount" INTEGER NOT NULL DEFAULT 0,
    "recommendationCount" INTEGER NOT NULL DEFAULT 0,
    "notes" TEXT,
    "startedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" DATETIME
);

-- CreateTable
CREATE TABLE "PricingRecommendation" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "runId" TEXT NOT NULL,
    "propertyId" TEXT NOT NULL,
    "stayDate" TEXT NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'GBP',
    "baseRate" REAL NOT NULL,
    "calculatedRate" REAL NOT NULL,
    "recommendedRate" REAL NOT NULL,
    "currentKnownRate" REAL,
    "minStay" INTEGER NOT NULL DEFAULT 2,
    "factorSeasonality" REAL NOT NULL DEFAULT 1,
    "factorDayOfWeek" REAL NOT NULL DEFAULT 1,
    "factorOccupancy" REAL NOT NULL DEFAULT 1,
    "factorLeadTime" REAL NOT NULL DEFAULT 1,
    "factorEvent" REAL NOT NULL DEFAULT 1,
    "factorMarket" REAL NOT NULL DEFAULT 1,
    "constraintsAppliedJson" TEXT NOT NULL DEFAULT '[]',
    "explanation" TEXT NOT NULL,
    "confidenceScore" REAL NOT NULL DEFAULT 0.75,
    "dataQualityStatus" TEXT NOT NULL DEFAULT 'Valid',
    "lifecycleState" TEXT NOT NULL DEFAULT 'NeedsReview',
    "approvedRate" REAL,
    "approvedBy" TEXT,
    "approvedAt" DATETIME,
    "rejectionReason" TEXT,
    "pmsCommandKey" TEXT,
    "channelStatus" TEXT,
    "lastSubmittedRate" REAL,
    "lastVerifiedRate" REAL,
    "verificationError" TEXT,
    "shadowModelRate" REAL,
    "mlBookingProb" REAL,
    "mlCancelProb" REAL,
    "mlExpectedRevenue" REAL,
    "mlEventImpactLiftPct" REAL,
    "mlModelVersion" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "PricingRecommendation_runId_fkey" FOREIGN KEY ("runId") REFERENCES "PricingRun" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "PricingRecommendation_propertyId_fkey" FOREIGN KEY ("propertyId") REFERENCES "Property" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "PublishingJob" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "recommendationId" TEXT,
    "propertyId" TEXT NOT NULL,
    "stayDate" TEXT NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "commandType" TEXT NOT NULL DEFAULT 'APPLY_RATES',
    "intendedRate" REAL NOT NULL,
    "minStay" INTEGER NOT NULL DEFAULT 2,
    "actor" TEXT NOT NULL,
    "status" TEXT NOT NULL,
    "pmsStatus" TEXT,
    "channelStatus" TEXT,
    "rollbackPayloadJson" TEXT,
    "responseJson" TEXT,
    "errorMessage" TEXT,
    "attemptCount" INTEGER NOT NULL DEFAULT 1,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "PublishingJob_recommendationId_fkey" FOREIGN KEY ("recommendationId") REFERENCES "PricingRecommendation" ("id") ON DELETE SET NULL ON UPDATE CASCADE,
    CONSTRAINT "PublishingJob_propertyId_fkey" FOREIGN KEY ("propertyId") REFERENCES "Property" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "AuditEvent" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "organisationId" TEXT NOT NULL DEFAULT 'org_iconic_spaces',
    "actor" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "scopeType" TEXT NOT NULL,
    "scopeId" TEXT NOT NULL,
    "previousValue" TEXT,
    "newValue" TEXT,
    "correlationId" TEXT,
    "details" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "SystemConfig" (
    "key" TEXT NOT NULL PRIMARY KEY,
    "value" TEXT NOT NULL,
    "updatedAt" DATETIME NOT NULL
);

-- CreateTable
CREATE TABLE "PmsDomainEventInbox" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "organisationId" TEXT NOT NULL DEFAULT 'org_iconic_spaces',
    "eventId" TEXT NOT NULL,
    "eventType" TEXT NOT NULL,
    "propertyIdsJson" TEXT NOT NULL DEFAULT '[]',
    "payloadJson" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'Pending',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "nextRetryAt" DATETIME,
    "lastError" TEXT,
    "receivedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "processedAt" DATETIME
);

-- CreateTable
CREATE TABLE "LocalEvent" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "source" TEXT NOT NULL,
    "externalEventId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "venueName" TEXT,
    "city" TEXT NOT NULL,
    "latitude" REAL,
    "longitude" REAL,
    "startAt" DATETIME NOT NULL,
    "endAt" DATETIME NOT NULL,
    "affectedNightsJson" TEXT NOT NULL DEFAULT '[]',
    "expectedAttendance" INTEGER,
    "venueCapacity" INTEGER,
    "ticketSignal" TEXT NOT NULL DEFAULT 'Unknown',
    "sourceConfidence" REAL NOT NULL DEFAULT 0.5,
    "isProxySignal" BOOLEAN NOT NULL DEFAULT false,
    "lastUpdatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "LocalAttraction" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "source" TEXT NOT NULL,
    "externalPlaceId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "city" TEXT NOT NULL,
    "latitude" REAL NOT NULL,
    "longitude" REAL NOT NULL,
    "capacity" INTEGER,
    "seasonalRelevance" TEXT NOT NULL DEFAULT 'YearRound',
    "isProxySignal" BOOLEAN NOT NULL DEFAULT true,
    "sourceConfidence" REAL NOT NULL DEFAULT 0.8,
    "lastUpdatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "PropertyLocationRelevance" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "propertyId" TEXT NOT NULL,
    "targetType" TEXT NOT NULL,
    "eventId" TEXT,
    "attractionId" TEXT,
    "haversineKm" REAL NOT NULL,
    "estimatedDriveMinutes" REAL,
    "estimatedWalkMinutes" REAL,
    "estimatedTransitMinutes" REAL,
    "routingSource" TEXT NOT NULL DEFAULT 'haversine_proxy',
    "relevanceScore" REAL NOT NULL,
    "computedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "PropertyLocationRelevance_propertyId_fkey" FOREIGN KEY ("propertyId") REFERENCES "Property" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "PropertyLocationRelevance_eventId_fkey" FOREIGN KEY ("eventId") REFERENCES "LocalEvent" ("id") ON DELETE CASCADE ON UPDATE CASCADE,
    CONSTRAINT "PropertyLocationRelevance_attractionId_fkey" FOREIGN KEY ("attractionId") REFERENCES "LocalAttraction" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "PropertyDateFeature" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "propertyId" TEXT NOT NULL,
    "stayDate" TEXT NOT NULL,
    "capturedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "featureSource" TEXT NOT NULL DEFAULT 'pms_reconciled+live_demand',
    "dataQualityStatus" TEXT NOT NULL DEFAULT 'Valid',
    "daysToArrival" INTEGER NOT NULL,
    "dayOfWeek" INTEGER NOT NULL,
    "month" INTEGER NOT NULL,
    "isWeekend" BOOLEAN NOT NULL,
    "isBankHoliday" BOOLEAN NOT NULL,
    "isOccupiedOrBlocked" BOOLEAN NOT NULL,
    "baseRate" REAL NOT NULL,
    "currentKnownRate" REAL,
    "onTheBooksPct" REAL NOT NULL,
    "pace7dBookings" INTEGER NOT NULL DEFAULT 0,
    "pace14dBookings" INTEGER NOT NULL DEFAULT 0,
    "histMonthOccPct" REAL,
    "histPropertyAdr" REAL,
    "avgLeadTimeDays" REAL,
    "cancelRatePropertyPct" REAL,
    "nearbyEventCount" INTEGER NOT NULL DEFAULT 0,
    "maxEventRelevance" REAL NOT NULL DEFAULT 0,
    "nearestEventKm" REAL,
    "nearestEventTravelMin" REAL,
    "attractionScore" REAL NOT NULL DEFAULT 0,
    "competitorSignalStatus" TEXT NOT NULL DEFAULT 'Missing',
    "weatherSignalStatus" TEXT NOT NULL DEFAULT 'Missing',
    "missingFieldsJson" TEXT NOT NULL DEFAULT '[]',
    CONSTRAINT "PropertyDateFeature_propertyId_fkey" FOREIGN KEY ("propertyId") REFERENCES "Property" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "ModelVersion" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "organisationId" TEXT NOT NULL DEFAULT 'org_iconic_spaces',
    "name" TEXT NOT NULL,
    "modelFamily" TEXT NOT NULL,
    "version" TEXT NOT NULL,
    "targetMetric" TEXT NOT NULL,
    "trainWindowStart" TEXT NOT NULL,
    "trainWindowEnd" TEXT NOT NULL,
    "valWindowStart" TEXT NOT NULL,
    "valWindowEnd" TEXT NOT NULL,
    "testWindowStart" TEXT NOT NULL,
    "testWindowEnd" TEXT NOT NULL,
    "sampleCount" INTEGER NOT NULL,
    "featureSchemaJson" TEXT NOT NULL,
    "artifactJson" TEXT NOT NULL,
    "metricsJson" TEXT NOT NULL,
    "baselineMetricsJson" TEXT NOT NULL,
    "elasticityJson" TEXT,
    "elasticityStatus" TEXT,
    "deploymentStatus" TEXT NOT NULL DEFAULT 'Candidate',
    "promotedBy" TEXT,
    "promotedAt" DATETIME,
    "notes" TEXT,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "EventImpactEstimate" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "organisationId" TEXT NOT NULL DEFAULT 'org_iconic_spaces',
    "scopeKey" TEXT NOT NULL,
    "eventType" TEXT NOT NULL,
    "propertyId" TEXT,
    "treatedNights" INTEGER NOT NULL,
    "controlNights" INTEGER NOT NULL,
    "treatedOccPct" REAL NOT NULL,
    "controlOccPct" REAL NOT NULL,
    "occLiftPctPoints" REAL NOT NULL,
    "treatedAdr" REAL NOT NULL,
    "controlAdr" REAL NOT NULL,
    "adrLiftPct" REAL NOT NULL,
    "evidenceStrength" TEXT NOT NULL,
    "recommendedMaxUpliftPct" REAL NOT NULL,
    "confidenceScore" REAL NOT NULL,
    "evaluatedWindow" TEXT NOT NULL,
    "computedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "EventImpactEstimate_propertyId_fkey" FOREIGN KEY ("propertyId") REFERENCES "Property" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "ForecastRun" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "organisationId" TEXT NOT NULL DEFAULT 'org_iconic_spaces',
    "modelVersionId" TEXT,
    "horizonDays" INTEGER NOT NULL,
    "scope" TEXT NOT NULL,
    "outputsJson" TEXT NOT NULL,
    "metricsSummaryJson" TEXT,
    "dataCoverageNotes" TEXT,
    "generatedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "ForecastRun_modelVersionId_fkey" FOREIGN KEY ("modelVersionId") REFERENCES "ModelVersion" ("id") ON DELETE SET NULL ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "Organisation" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "name" TEXT NOT NULL,
    "timezone" TEXT NOT NULL DEFAULT 'Europe/London',
    "currency" TEXT NOT NULL DEFAULT 'GBP',
    "planTier" TEXT NOT NULL DEFAULT 'Enterprise',
    "autoPublishEnabled" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "User" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "organisationId" TEXT NOT NULL DEFAULT 'org_iconic_spaces',
    "email" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "role" TEXT NOT NULL DEFAULT 'Operator',
    "passwordHash" TEXT NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "lastActiveAt" DATETIME,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "User_organisationId_fkey" FOREIGN KEY ("organisationId") REFERENCES "Organisation" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "CompetitorObservation" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "organisationId" TEXT NOT NULL DEFAULT 'org_iconic_spaces',
    "propertyId" TEXT,
    "submarket" TEXT NOT NULL,
    "competitorName" TEXT NOT NULL,
    "stayDate" TEXT NOT NULL,
    "observedRate" REAL NOT NULL,
    "available" BOOLEAN NOT NULL DEFAULT true,
    "minStay" INTEGER,
    "currency" TEXT NOT NULL DEFAULT 'GBP',
    "source" TEXT NOT NULL,
    "confidenceScore" REAL NOT NULL DEFAULT 0.5,
    "observedAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "TrainingDataset" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "organisationId" TEXT NOT NULL DEFAULT 'org_iconic_spaces',
    "version" TEXT NOT NULL,
    "windowStart" TEXT NOT NULL,
    "windowEnd" TEXT NOT NULL,
    "bookingRowCount" INTEGER NOT NULL,
    "dailyGridRowCount" INTEGER NOT NULL,
    "featureCount" INTEGER NOT NULL,
    "qualitySummaryJson" TEXT NOT NULL,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- CreateTable
CREATE TABLE "IntegrationConfig" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "organisationId" TEXT NOT NULL DEFAULT 'org_iconic_spaces',
    "provider" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "status" TEXT NOT NULL DEFAULT 'Disconnected',
    "configJson" TEXT NOT NULL DEFAULT '{}',
    "lastTestedAt" DATETIME,
    "lastSyncAt" DATETIME,
    "lastError" TEXT,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "IntegrationConfig_organisationId_fkey" FOREIGN KEY ("organisationId") REFERENCES "Organisation" ("id") ON DELETE CASCADE ON UPDATE CASCADE
);

-- CreateTable
CREATE TABLE "PropertyDailyPerformance" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "propertyId" TEXT NOT NULL,
    "stayDate" TEXT NOT NULL,
    "occupied" BOOLEAN NOT NULL DEFAULT false,
    "realizedAdr" REAL,
    "revenue" REAL NOT NULL DEFAULT 0,
    "channel" TEXT,
    "updatedAt" DATETIME NOT NULL
);

-- CreateIndex
CREATE UNIQUE INDEX "Property_code_key" ON "Property"("code");

-- CreateIndex
CREATE UNIQUE INDEX "PricingPolicyConfig_propertyId_key" ON "PricingPolicyConfig"("propertyId");

-- CreateIndex
CREATE UNIQUE INDEX "Reservation_reservationNum_key" ON "Reservation"("reservationNum");

-- CreateIndex
CREATE INDEX "Reservation_propertyId_checkInDate_idx" ON "Reservation"("propertyId", "checkInDate");

-- CreateIndex
CREATE INDEX "Reservation_status_idx" ON "Reservation"("status");

-- CreateIndex
CREATE INDEX "Reservation_source_idx" ON "Reservation"("source");

-- CreateIndex
CREATE INDEX "BlockedDate_propertyId_startDate_idx" ON "BlockedDate"("propertyId", "startDate");

-- CreateIndex
CREATE INDEX "DailyRateSnapshot_propertyId_stayDate_idx" ON "DailyRateSnapshot"("propertyId", "stayDate");

-- CreateIndex
CREATE UNIQUE INDEX "DailyRateSnapshot_propertyId_stayDate_source_key" ON "DailyRateSnapshot"("propertyId", "stayDate", "source");

-- CreateIndex
CREATE INDEX "PricingRun_organisationId_startedAt_idx" ON "PricingRun"("organisationId", "startedAt");

-- CreateIndex
CREATE INDEX "PricingRecommendation_lifecycleState_idx" ON "PricingRecommendation"("lifecycleState");

-- CreateIndex
CREATE INDEX "PricingRecommendation_stayDate_idx" ON "PricingRecommendation"("stayDate");

-- CreateIndex
CREATE UNIQUE INDEX "PricingRecommendation_propertyId_stayDate_key" ON "PricingRecommendation"("propertyId", "stayDate");

-- CreateIndex
CREATE UNIQUE INDEX "PublishingJob_idempotencyKey_key" ON "PublishingJob"("idempotencyKey");

-- CreateIndex
CREATE INDEX "PublishingJob_propertyId_stayDate_idx" ON "PublishingJob"("propertyId", "stayDate");

-- CreateIndex
CREATE INDEX "PublishingJob_status_idx" ON "PublishingJob"("status");

-- CreateIndex
CREATE INDEX "AuditEvent_organisationId_createdAt_idx" ON "AuditEvent"("organisationId", "createdAt");

-- CreateIndex
CREATE INDEX "AuditEvent_scopeType_scopeId_idx" ON "AuditEvent"("scopeType", "scopeId");

-- CreateIndex
CREATE INDEX "AuditEvent_createdAt_idx" ON "AuditEvent"("createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "PmsDomainEventInbox_eventId_key" ON "PmsDomainEventInbox"("eventId");

-- CreateIndex
CREATE INDEX "PmsDomainEventInbox_organisationId_status_receivedAt_idx" ON "PmsDomainEventInbox"("organisationId", "status", "receivedAt");

-- CreateIndex
CREATE INDEX "PmsDomainEventInbox_status_receivedAt_idx" ON "PmsDomainEventInbox"("status", "receivedAt");

-- CreateIndex
CREATE INDEX "LocalEvent_city_startAt_idx" ON "LocalEvent"("city", "startAt");

-- CreateIndex
CREATE UNIQUE INDEX "LocalEvent_source_externalEventId_key" ON "LocalEvent"("source", "externalEventId");

-- CreateIndex
CREATE INDEX "LocalAttraction_city_category_idx" ON "LocalAttraction"("city", "category");

-- CreateIndex
CREATE UNIQUE INDEX "LocalAttraction_source_externalPlaceId_key" ON "LocalAttraction"("source", "externalPlaceId");

-- CreateIndex
CREATE INDEX "PropertyLocationRelevance_propertyId_targetType_idx" ON "PropertyLocationRelevance"("propertyId", "targetType");

-- CreateIndex
CREATE INDEX "PropertyDateFeature_stayDate_idx" ON "PropertyDateFeature"("stayDate");

-- CreateIndex
CREATE UNIQUE INDEX "PropertyDateFeature_propertyId_stayDate_key" ON "PropertyDateFeature"("propertyId", "stayDate");

-- CreateIndex
CREATE INDEX "ModelVersion_organisationId_targetMetric_deploymentStatus_idx" ON "ModelVersion"("organisationId", "targetMetric", "deploymentStatus");

-- CreateIndex
CREATE INDEX "ModelVersion_targetMetric_deploymentStatus_idx" ON "ModelVersion"("targetMetric", "deploymentStatus");

-- CreateIndex
CREATE UNIQUE INDEX "EventImpactEstimate_scopeKey_key" ON "EventImpactEstimate"("scopeKey");

-- CreateIndex
CREATE INDEX "EventImpactEstimate_organisationId_idx" ON "EventImpactEstimate"("organisationId");

-- CreateIndex
CREATE INDEX "ForecastRun_organisationId_generatedAt_idx" ON "ForecastRun"("organisationId", "generatedAt");

-- CreateIndex
CREATE UNIQUE INDEX "User_email_key" ON "User"("email");

-- CreateIndex
CREATE INDEX "User_organisationId_role_idx" ON "User"("organisationId", "role");

-- CreateIndex
CREATE INDEX "CompetitorObservation_organisationId_submarket_stayDate_idx" ON "CompetitorObservation"("organisationId", "submarket", "stayDate");

-- CreateIndex
CREATE INDEX "CompetitorObservation_submarket_stayDate_idx" ON "CompetitorObservation"("submarket", "stayDate");

-- CreateIndex
CREATE INDEX "CompetitorObservation_propertyId_stayDate_idx" ON "CompetitorObservation"("propertyId", "stayDate");

-- CreateIndex
CREATE UNIQUE INDEX "TrainingDataset_version_key" ON "TrainingDataset"("version");

-- CreateIndex
CREATE INDEX "TrainingDataset_organisationId_createdAt_idx" ON "TrainingDataset"("organisationId", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "IntegrationConfig_organisationId_provider_key" ON "IntegrationConfig"("organisationId", "provider");

-- CreateIndex
CREATE INDEX "PropertyDailyPerformance_stayDate_idx" ON "PropertyDailyPerformance"("stayDate");

-- CreateIndex
CREATE UNIQUE INDEX "PropertyDailyPerformance_propertyId_stayDate_key" ON "PropertyDailyPerformance"("propertyId", "stayDate");

